//! The pinned E5 graph emits per-token hidden states. Query and passage use
//! the same unpadded input protocol, masked mean pooling and normalization.
use anyhow::{anyhow, ensure, Result};
use std::path::Path;
use tokenizers::{Tokenizer, TruncationParams};
use tract_onnx::prelude::*;

pub const WIDTH: usize = 384;
pub const RUNTIME: &str = "tract-0.22.6";
pub type Vector = [f32; WIDTH];

pub struct Encoder {
    tokenizer: Tokenizer,
    plan: TypedRunnableModel<TypedModel>,
}

impl Encoder {
    pub fn load(graph: &Path, vocabulary: &Path) -> Result<Self> {
        let mut tokenizer = Tokenizer::from_file(vocabulary).map_err(|e| anyhow!(e))?;
        tokenizer.with_padding(None);
        tokenizer
            .with_truncation(Some(TruncationParams {
                max_length: 64,
                ..Default::default()
            }))
            .map_err(|e| anyhow!(e))?;
        let plan = tract_onnx::onnx()
            .model_for_path(graph)?
            .into_optimized()?
            .into_runnable()?;
        Ok(Self { tokenizer, plan })
    }

    pub fn query(&self, query: &str) -> Result<Vector> {
        self.embed("query", query)
    }

    pub fn passage(&self, passage: &str) -> Result<Vector> {
        self.embed("passage", passage)
    }

    fn embed(&self, prefix: &str, text: &str) -> Result<Vector> {
        // Bound tokenizer work before applying the 64-token model limit.
        let end = text.char_indices().nth(4096).map_or(text.len(), |(i, _)| i);
        let encoding = self
            .tokenizer
            .encode(format!("{prefix}: {}", &text[..end]), true)
            .map_err(|e| anyhow!(e))?;
        let len = encoding.len();
        let tensor = |values: &[u32]| -> Result<TValue> {
            let values: Vec<i64> = values.iter().copied().map(i64::from).collect();
            Ok(Tensor::from_shape(&[1, len], &values)?.into())
        };
        let mask = encoding.get_attention_mask();
        let output = self.plan.run(tvec!(
            tensor(encoding.get_ids())?,
            tensor(mask)?,
            tensor(encoding.get_type_ids())?
        ))?;
        let states = &output[0];
        ensure!(
            states.shape() == [1, len, WIDTH],
            "unexpected E5 output shape"
        );
        let mut pooled = [0.; WIDTH];
        for (token, &present) in states.as_slice::<f32>()?.chunks_exact(WIDTH).zip(mask) {
            if present != 0 {
                for (sum, component) in pooled.iter_mut().zip(token) {
                    *sum += component;
                }
            }
        }
        // Normalizing the sum cancels the mean's positive scalar divisor.
        let norm = cosine(&pooled, &pooled).sqrt();
        ensure!(norm.is_finite() && norm > 0., "invalid E5 vector");
        for value in &mut pooled {
            *value /= norm;
        }
        Ok(pooled)
    }
}

pub fn cosine(a: &Vector, b: &Vector) -> f32 {
    a.iter().zip(b).map(|(x, y)| x * y).sum()
}
