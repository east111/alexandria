//! A share of one credential: the share file, the share link when one can
//! be offered, and what a checker will see.
//!
//! Mirrors `CredentialShare` and its parts in `src/types/index.ts`. Built by
//! [`crate::credentials::share::share`]; the frontend only renders it.

use serde::Serialize;

use crate::domain::credential_trust::CredentialTrustView;
use crate::domain::vc::VerificationResult;

/// What `share_credential` returns.
#[derive(Debug, Clone, Serialize)]
pub struct CredentialShare {
    /// The share file: a credential bundle (§14.20.5) holding the one
    /// credential, JCS-canonical.
    pub share_file: String,
    /// The verify page's address, `#`, then the share file encoded by
    /// `alexandria_verify::share_link`. `None` when no link can be offered;
    /// `link_withheld` says why.
    pub link: Option<String>,
    pub link_withheld: Option<LinkWithheld>,
    pub preview: SharePreview,
}

/// Why a share offers the file and no link.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "reason", rename_all = "snake_case")]
pub enum LinkWithheld {
    /// The network profile names no verify page.
    NoVerifyPage,
    /// The link would be `length` characters, over the `limit`.
    TooLong { length: usize, limit: usize },
}

/// The share file verified the way a checker's tool verifies it.
#[derive(Debug, Clone, Serialize)]
pub struct SharePreview {
    /// The verification library's result for the credential in the share
    /// file: the verdict, pending reasons and the status date
    /// (`statusValidFrom`).
    pub result: VerificationResult,
    /// Who stands behind the credential, read from the same share file.
    pub trust: CredentialTrustView,
    /// True when the result is pending because the device does not hold the
    /// issuer's signed status: sharing again once it arrives includes it.
    pub issuer_status_missing: bool,
}
