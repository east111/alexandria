//! Share links (§14.20.5): a share file carried in the part of an address
//! after `#`.
//!
//! A share file is a credential bundle holding one credential. Its link is
//! the verify page's address, `#`, then the fragment [`encode`] makes:
//!
//! ```text
//! v1.<base64url without padding of the raw DEFLATE (RFC 1951) of the file>
//! ```
//!
//! Raw DEFLATE is what a browser's `DecompressionStream('deflate-raw')`
//! inflates, so a web page decodes a link with no library. The part after
//! `#` is not sent to the web server.
//!
//! A link is untrusted input, so [`decode_fragment`] inflates at most
//! [`MAX_INFLATED_BYTES`], the bundle size limit: a hostile link cannot make
//! a decoder allocate more than the bundle it is about to open could hold.
//! The bytes it returns are still unchecked; open them with
//! [`crate::bundle::open`].
//!
//! Like the rest of the crate this performs no I/O.

use std::io::{Read, Write};

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use flate2::read::DeflateDecoder;
use flate2::write::DeflateEncoder;
use flate2::Compression;

use crate::bundle::BUNDLE_JSON_LIMITS;

/// The version tag every fragment this crate writes begins with.
pub const VERSION_TAG: &str = "v1.";

/// The most a fragment may inflate to: the bundle size limit.
pub const MAX_INFLATED_BYTES: usize = BUNDLE_JSON_LIMITS.max_bytes;

/// The longest fragment [`decode_fragment`] reads: the base64url length of
/// [`MAX_INFLATED_BYTES`] stored uncompressed, with room for DEFLATE's block
/// headers. Anything longer is refused before it is decoded.
pub const MAX_FRAGMENT_CHARS: usize =
    VERSION_TAG.len() + 4 * (MAX_INFLATED_BYTES + 4096).div_ceil(3);

/// Why a fragment did not decode.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum LinkError {
    /// The link has no `#`.
    #[error("the link carries no share file")]
    NoFragment,
    /// Not a fragment this crate writes: another version, or none.
    #[error("unsupported share link version")]
    UnsupportedVersion,
    #[error("share link is longer than {MAX_FRAGMENT_CHARS} characters")]
    TooLong,
    #[error("share link is not base64url without padding")]
    Encoding,
    #[error("share link is not raw DEFLATE: {0}")]
    Compression(String),
    /// Bytes follow the end of the DEFLATE stream.
    #[error("share link has bytes after its compressed data")]
    TrailingData,
    #[error("share link inflates past {MAX_INFLATED_BYTES} bytes")]
    TooLarge,
}

/// The fragment that carries `file`, without the `#`.
pub fn encode(file: &[u8]) -> String {
    let mut encoder = DeflateEncoder::new(Vec::new(), Compression::best());
    encoder
        .write_all(file)
        .and_then(|()| encoder.finish())
        .map(|compressed| format!("{VERSION_TAG}{}", URL_SAFE_NO_PAD.encode(compressed)))
        .expect("compressing into memory cannot fail")
}

/// `page`, `#`, and the fragment carrying `file`.
pub fn link(page: &str, file: &[u8]) -> String {
    format!("{page}#{}", encode(file))
}

/// The file a link carries: [`decode_fragment`] of everything after its
/// first `#`.
pub fn decode_link(link: &str) -> Result<Vec<u8>, LinkError> {
    let (_, fragment) = link.split_once('#').ok_or(LinkError::NoFragment)?;
    decode_fragment(fragment)
}

/// The file a fragment (the text after `#`) carries.
pub fn decode_fragment(fragment: &str) -> Result<Vec<u8>, LinkError> {
    decode_bounded(fragment, MAX_INFLATED_BYTES)
}

fn decode_bounded(fragment: &str, max_inflated: usize) -> Result<Vec<u8>, LinkError> {
    if fragment.len() > MAX_FRAGMENT_CHARS {
        return Err(LinkError::TooLong);
    }
    let encoded = fragment
        .strip_prefix(VERSION_TAG)
        .ok_or(LinkError::UnsupportedVersion)?;
    let compressed = URL_SAFE_NO_PAD
        .decode(encoded)
        .map_err(|_| LinkError::Encoding)?;
    let mut decoder = DeflateDecoder::new(compressed.as_slice());
    let mut file = Vec::new();
    // One byte past the cap tells an exact fit from an overflow.
    (&mut decoder)
        .take(max_inflated as u64 + 1)
        .read_to_end(&mut file)
        .map_err(|e| LinkError::Compression(e.to_string()))?;
    if file.len() > max_inflated {
        return Err(LinkError::TooLarge);
    }
    if decoder.total_in() != compressed.len() as u64 {
        return Err(LinkError::TrailingData);
    }
    Ok(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    const PAGE: &str = "https://verify.example/check";

    fn sample() -> Vec<u8> {
        br#"{"credentials":[],"format_version":"alexandria-credential-bundle/2.0","status_list_credentials":[]}"#.to_vec()
    }

    fn raw_deflate(bytes: &[u8]) -> Vec<u8> {
        let mut encoder = DeflateEncoder::new(Vec::new(), Compression::best());
        encoder.write_all(bytes).unwrap();
        encoder.finish().unwrap()
    }

    #[test]
    fn a_link_decodes_to_the_exact_bytes_it_was_made_from() {
        let file = sample();
        let link = link(PAGE, &file);
        assert!(
            link.starts_with("https://verify.example/check#v1."),
            "{link}"
        );
        assert_eq!(decode_link(&link).unwrap(), file);
        assert_eq!(decode_fragment(&encode(&file)).unwrap(), file);
    }

    /// The format is the version tag, then base64url without padding of the
    /// raw DEFLATE stream: what a browser undoes with
    /// `DecompressionStream('deflate-raw')`.
    #[test]
    fn the_fragment_is_the_tag_then_unpadded_base64url_of_raw_deflate() {
        let file = sample();
        let fragment = encode(&file);
        let body = fragment.strip_prefix("v1.").unwrap();
        assert!(body
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_'));
        let compressed = URL_SAFE_NO_PAD.decode(body).unwrap();
        let mut inflated = Vec::new();
        DeflateDecoder::new(compressed.as_slice())
            .read_to_end(&mut inflated)
            .unwrap();
        assert_eq!(inflated, file);
        assert_eq!(encode(&file), fragment, "deterministic");
    }

    #[test]
    fn a_fragment_that_is_not_the_format_is_refused() {
        let good = encode(&sample());
        let body = good.strip_prefix(VERSION_TAG).unwrap();
        assert_eq!(decode_link(PAGE), Err(LinkError::NoFragment));
        assert_eq!(
            decode_fragment(&format!("v2.{body}")),
            Err(LinkError::UnsupportedVersion)
        );
        assert_eq!(decode_fragment(body), Err(LinkError::UnsupportedVersion));
        assert_eq!(
            decode_fragment(&format!("{good}=")),
            Err(LinkError::Encoding),
            "padding"
        );
        assert_eq!(
            decode_fragment(&format!("{good}+")),
            Err(LinkError::Encoding),
            "standard base64 alphabet"
        );
        let garbage = format!("{VERSION_TAG}{}", URL_SAFE_NO_PAD.encode([0xff; 8]));
        assert!(
            matches!(decode_fragment(&garbage), Err(LinkError::Compression(_))),
            "{:?}",
            decode_fragment(&garbage)
        );
    }

    #[test]
    fn bytes_after_the_compressed_stream_are_refused() {
        let mut compressed = raw_deflate(&sample());
        compressed.extend_from_slice(b"extra");
        let fragment = format!("{VERSION_TAG}{}", URL_SAFE_NO_PAD.encode(compressed));
        assert_eq!(decode_fragment(&fragment), Err(LinkError::TrailingData));
    }

    /// A short link that inflates past the bundle limit is refused without
    /// holding more than the limit in memory.
    #[test]
    fn a_link_that_inflates_past_the_bundle_limit_is_refused() {
        let bomb = vec![b' '; MAX_INFLATED_BYTES + 1];
        let fragment = encode(&bomb);
        assert!(fragment.len() < 64 * 1024, "{}", fragment.len());
        assert_eq!(decode_fragment(&fragment), Err(LinkError::TooLarge));

        let exact = encode(&bomb[..MAX_INFLATED_BYTES]);
        assert_eq!(decode_fragment(&exact).unwrap().len(), MAX_INFLATED_BYTES);
        assert_eq!(decode_bounded(&encode(b"abc"), 2), Err(LinkError::TooLarge));
    }

    #[test]
    fn an_overlong_fragment_is_refused_before_decoding() {
        let fragment = format!("{VERSION_TAG}{}", "A".repeat(MAX_FRAGMENT_CHARS));
        assert_eq!(decode_fragment(&fragment), Err(LinkError::TooLong));
    }
}
