use std::{io::Cursor, ops::Range};

use base64::{engine::general_purpose::STANDARD, Engine};
use dom_query::{Document, NodeRef};
use image::{DynamicImage, ImageDecoder, ImageFormat, ImageReader};
use pulldown_cmark::{Event, Parser, Tag, TagEnd};
use serde::Serialize;
use serde_json::{json, Value};

use crate::{Error, Result};

fn invalid() -> Error {
    Error::Invalid("Choose an embedded PNG or JPEG lesson image within the size limit".into())
}

#[derive(Serialize)]
pub struct LessonImage {
    pub index: usize,
    pub alt: String,
}

fn embedded(src: &str) -> bool {
    src.starts_with("data:image/png;base64,") || src.starts_with("data:image/jpeg;base64,")
}

struct MarkdownImage<'a> {
    range: Range<usize>,
    src: pulldown_cmark::CowStr<'a>,
    alt: String,
    nearby: String,
}

fn markdown_images(lesson: &str) -> Vec<MarkdownImage<'_>> {
    let mut events = Parser::new(lesson).into_offset_iter().peekable();
    let mut previous = String::new();
    let mut images = Vec::new();
    while let Some((event, range)) = events.next() {
        match event {
            Event::Text(text) => previous = adjacent(&text, true),
            Event::Start(Tag::Image { dest_url, .. }) => {
                let mut alt = String::new();
                let mut depth = 1;
                for (part, _) in events.by_ref() {
                    match part {
                        Event::Start(Tag::Image { .. }) => depth += 1,
                        Event::End(TagEnd::Image) => {
                            depth -= 1;
                            if depth == 0 {
                                break;
                            }
                        }
                        Event::Text(s) | Event::Code(s) => alt.push_str(&s),
                        _ => {}
                    }
                }
                let next = match events.peek() {
                    Some((Event::Text(s), _)) => adjacent(s, false),
                    _ => String::new(),
                };
                images.push(MarkdownImage {
                    range,
                    src: dest_url,
                    alt,
                    nearby: join_neighbors([std::mem::take(&mut previous), next]),
                });
            }
            _ => previous.clear(),
        }
    }
    images
}

pub(super) fn choices(lesson: &str) -> Vec<LessonImage> {
    let doc = Document::fragment(lesson);
    let html = doc.select("img");
    let mut choices: Vec<_> = html
        .nodes()
        .iter()
        .enumerate()
        .filter(|(_, n)| n.attr("src").is_some_and(|s| embedded(&s)))
        .map(|(index, n)| LessonImage {
            index,
            alt: n.attr_or("alt", "").to_string(),
        })
        .collect();
    choices.extend(
        markdown_images(lesson)
            .into_iter()
            .enumerate()
            .filter(|(_, m)| embedded(&m.src))
            .map(|(i, m)| LessonImage {
                index: html.length() + i,
                alt: m.alt,
            }),
    );
    choices
}

fn adjacent(text: &str, before: bool) -> String {
    // HTML and Markdown can be mixed in the same authoring field. An
    // adjacent text node can itself contain the encoded source of an image.
    if text.to_ascii_lowercase().contains("data:") {
        return String::new();
    }
    let normalized = text.replace("\r\n", "\n");
    let nearest = if before {
        normalized.trim().rsplit("\n\n").next()
    } else {
        normalized.trim().split("\n\n").next()
    };
    let text = nearest
        .unwrap_or_default()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let start = if before {
        text.chars().count().saturating_sub(400)
    } else {
        0
    };
    text.chars().skip(start).take(400).collect()
}

fn join_neighbors(parts: [String; 2]) -> String {
    parts
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

fn raster(src: &str) -> Result<String> {
    let (format, encoded) = src
        .strip_prefix("data:image/png;base64,")
        .map(|s| (ImageFormat::Png, s))
        .or_else(|| {
            src.strip_prefix("data:image/jpeg;base64,")
                .map(|s| (ImageFormat::Jpeg, s))
        })
        .ok_or_else(invalid)?;
    let bytes = STANDARD.decode(encoded).map_err(|_| invalid())?;
    let mut reader = ImageReader::with_format(Cursor::new(bytes), format);
    let mut limits = image::Limits::default();
    limits.max_image_width = Some(4096);
    limits.max_image_height = Some(4096);
    limits.max_alloc = Some(64 << 20);
    reader.limits(limits);
    let mut decoder = reader.into_decoder().map_err(|_| invalid())?;
    if decoder.total_bytes() > 64 << 20 {
        return Err(invalid());
    }
    let orientation = decoder.orientation().map_err(|_| invalid())?;
    let mut pixels = DynamicImage::from_decoder(decoder).map_err(|_| invalid())?;
    pixels.apply_orientation(orientation);
    if pixels.width() > 1280 || pixels.height() > 1280 {
        pixels = pixels.thumbnail(1280, 1280);
    }
    // Keep diagrams legible when they compress well. A 400px RGBA bitmap
    // also fits the wire budget in the worst case after base64 encoding.
    let encode = |pixels: &DynamicImage| -> Result<Vec<u8>> {
        let mut png = Cursor::new(Vec::new());
        pixels
            .to_rgba8()
            .write_to(&mut png, ImageFormat::Png)
            .map_err(|_| invalid())?;
        Ok(png.into_inner())
    };
    let mut png = encode(&pixels)?;
    if png.len() > 650_000 {
        png = encode(&pixels.thumbnail(400, 400))?;
    }
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(png)))
}

fn html_context(node: &NodeRef<'_>) -> String {
    let neighbor = |mut sibling: Option<NodeRef<'_>>, before: bool| {
        while let Some(n) = sibling {
            if n.is_text() && n.text().trim().is_empty() {
                sibling = if before {
                    n.prev_sibling()
                } else {
                    n.next_sibling()
                };
                continue;
            }
            if n.is_text() || n.has_name("p") || n.has_name("figcaption") {
                if n.has_attr("hidden") || n.has_attr("style") || n.has_attr("aria-hidden") {
                    return String::new();
                }
                // Use direct text only: no nested scripts, forms or hidden spans.
                let text = if n.is_text() {
                    n.text().to_string()
                } else {
                    n.children_it(false)
                        .filter(|c| c.is_text())
                        .map(|c| c.text().to_string())
                        .collect::<Vec<_>>()
                        .join(" ")
                };
                return adjacent(&text, before);
            }
            break;
        }
        String::new()
    };
    join_neighbors([
        neighbor(node.prev_sibling(), true),
        neighbor(node.next_sibling(), false),
    ])
}

/// Only the selected pixels and adjacent text leave the lesson. Never fetch
/// an image URL or forward the original file with its metadata.
pub fn image_description_payload(lesson: &str, index: usize) -> Result<Value> {
    super::bounded(lesson, super::MAX_IMAGE_LESSON_BYTES, "Lesson")?;
    let doc = Document::fragment(lesson);
    let images = doc.select("img");
    let (pixels, nearby) = if let Some(n) = images.get(index) {
        (
            raster(&n.attr("src").ok_or_else(invalid)?)?,
            html_context(n),
        )
    } else {
        let m = markdown_images(lesson)
            .into_iter()
            .nth(index - images.length())
            .ok_or_else(invalid)?;
        (raster(&m.src)?, m.nearby)
    };
    Ok(json!({"image": pixels, "nearby_text": nearby}))
}

pub(super) fn set_alt(lesson: &str, index: usize, alt: &str) -> Result<String> {
    let doc = Document::fragment(lesson);
    let images = doc.select("img");
    if let Some(node) = images.get(index) {
        node.set_attr("alt", alt);
        return Ok(doc.html_root().inner_html().to_string());
    }
    let m = markdown_images(lesson)
        .into_iter()
        .nth(index - images.length())
        .ok_or_else(invalid)?;
    // The player renders sanitized HTML. Convert only this Markdown image
    // into an ordinary img, leaving all other author source intact.
    let fragment = Document::fragment("<img>");
    let img = fragment.select("img");
    img.set_attr("src", &m.src);
    img.set_attr("alt", alt);
    let mut kept = lesson.to_owned();
    kept.replace_range(m.range, &img.html());
    Ok(kept)
}
