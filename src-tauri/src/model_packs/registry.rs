//! Immutable on-device model pack specifications.

/// One file a model needs, pinned by content.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ModelFile {
    /// File name inside the model's directory.
    pub name: &'static str,
    /// Download URL, pinned to an immutable revision.
    pub url: &'static str,
    /// Exact size in bytes.
    pub size: u64,
    /// Lower-case hex SHA-256 of the file.
    pub sha256: &'static str,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PackSpec<'a, const N: usize> {
    pub id: &'static str,
    pub revision: &'static str,
    pub files: [&'a ModelFile; N],
}

impl<const N: usize> PackSpec<'_, N> {
    pub fn size_bytes(&self) -> u64 {
        self.files.iter().map(|file| file.size).sum()
    }
}

pub const WHISPER_TINY_EN_Q8: PackSpec<'static, 3> = PackSpec {
    id: "whisper-tiny-en-q8",
    revision: "02d8350e5402f18725eadb6101b4963d181b0b5e",
    files: [
        &ModelFile {
        name: "config.json",
        url: "https://huggingface.co/lmz/candle-whisper/resolve/02d8350e5402f18725eadb6101b4963d181b0b5e/config-tiny-en.json",
        size: 1937,
        sha256: "b5366317df280f79e6cc366f259f379674f81a8721d458acf2e00680ccb10b1d",
    },
        &ModelFile {
        name: "tokenizer.json",
        url: "https://huggingface.co/lmz/candle-whisper/resolve/02d8350e5402f18725eadb6101b4963d181b0b5e/tokenizer-tiny-en.json",
        size: 2405679,
        sha256: "5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0",
    },
        &ModelFile {
        name: "model.gguf",
        url: "https://huggingface.co/lmz/candle-whisper/resolve/02d8350e5402f18725eadb6101b4963d181b0b5e/model-tiny-en-q80.gguf",
        size: 41841216,
        sha256: "07997efe0b8d3577fc45d9b307ef578a01346f4088a5da4bd92377aaa3f72986",
    },
    ],
};

pub const WHISPER_TINY_Q8: PackSpec<'static, 3> = PackSpec {
    id: "whisper-tiny-q8",
    revision: "02d8350e5402f18725eadb6101b4963d181b0b5e",
    files: [
        &ModelFile {
        name: "config.json",
        url: "https://huggingface.co/lmz/candle-whisper/resolve/02d8350e5402f18725eadb6101b4963d181b0b5e/config-tiny.json",
        size: 1983,
        sha256: "ffdccec4f3211f4c63310f2b7098f309fe70f3952cedc5e4d11e43f5b2379b98",
    },
        &ModelFile {
        name: "tokenizer.json",
        url: "https://huggingface.co/lmz/candle-whisper/resolve/02d8350e5402f18725eadb6101b4963d181b0b5e/tokenizer-tiny.json",
        size: 2480452,
        sha256: "dfc530298b6fbed1a97c6472c575b026453706e2a204c7f7038f2c9d208b0759",
    },
        &ModelFile {
        name: "model.gguf",
        url: "https://huggingface.co/lmz/candle-whisper/resolve/02d8350e5402f18725eadb6101b4963d181b0b5e/model-tiny-q80.gguf",
        size: 41841632,
        sha256: "edcc907db61aef092f1244dc1e53c55056b472be343e9bbb4dc12ebd4740392f",
    },
    ],
};

pub const WHISPER_BASE_EN: PackSpec<'static, 3> = PackSpec {
    id: "whisper-base-en",
    revision: "911407f4214e0e1d82085af863093ec0b66f9cd6",
    files: [
        &ModelFile {
        name: "config.json",
        url: "https://huggingface.co/openai/whisper-base.en/resolve/911407f4214e0e1d82085af863093ec0b66f9cd6/config.json",
        size: 1937,
        sha256: "160c1df40a60d4ef5a6014d536fd845c33aabfd1f318458ac7f87cfe91ebbe76",
    },
        &ModelFile {
        name: "tokenizer.json",
        url: "https://huggingface.co/openai/whisper-base.en/resolve/911407f4214e0e1d82085af863093ec0b66f9cd6/tokenizer.json",
        size: 2405679,
        sha256: "5eb60cec1e77aeeb6869a2bb5a8e01a84c3fe5d072d75369343021fe6f5310d0",
    },
        &ModelFile {
        name: "model.safetensors",
        url: "https://huggingface.co/openai/whisper-base.en/resolve/911407f4214e0e1d82085af863093ec0b66f9cd6/model.safetensors",
        size: 290401888,
        sha256: "d4dd5542fd6a1d35639e21384238f3bfe6c557c849d392b5905d33ee29e71db5",
    },
    ],
};

pub const SEARCH_PACK: PackSpec<'static, 2> = PackSpec {
    id: "multilingual-e5-small-int8",
    revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
    files: [
        &ModelFile {
            name: "model_int8.onnx",
            url: "https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/onnx/model_int8.onnx",
            size: 118_054_593,
            sha256: "4d24e2bc01a447951524466ef533e52944bf48509e6552810bcee1a2711cb02c",
        },
        &ModelFile {
            name: "tokenizer.json",
            url: "https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/tokenizer.json",
            size: 17_082_730,
            sha256: "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39",
        },
    ],
};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_files_match_the_approved_export() {
        assert_eq!(SEARCH_PACK.size_bytes(), 135_137_323);
        assert_eq!(
            SEARCH_PACK.revision,
            "761b726dd34fb83930e26aab4e9ac3899aa1fa78"
        );
        for file in SEARCH_PACK.files {
            assert!(file.url.starts_with("https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/"));
        }
        let [graph, tokenizer] = SEARCH_PACK.files;
        assert!(graph.url.ends_with("/onnx/model_int8.onnx"));
        assert_eq!(graph.size, 118_054_593);
        assert_eq!(
            graph.sha256,
            "4d24e2bc01a447951524466ef533e52944bf48509e6552810bcee1a2711cb02c"
        );
        assert!(tokenizer.url.ends_with("/tokenizer.json"));
        assert_eq!(
            tokenizer.sha256,
            "0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39"
        );
    }
}
