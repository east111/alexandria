//! The reference credential verifier, exposed to JavaScript.
//!
//! Two calls, both taking and returning JSON text:
//!
//! - [`inspect`] reads the input and says how many credentials it holds and
//!   which DNS names the caller should look up TXT records for (one per
//!   organisation a credential's issuer names).
//! - [`verify`] verifies every credential in the input at a given time, with
//!   whatever DNS answers the caller obtained, and returns one result per
//!   credential: the decision, the pending reasons, the per-check result, the
//!   provenance case and the status date. Codes, not sentences.
//!
//! The input is a share link (or just the text after its `#`), a share file
//! or bundle of any supported format version, a bare credential, or an array
//! of credentials. A bundle's own signed status lists are the only status
//! evidence; nothing is fetched. Like `alexandria-verify`, this crate
//! performs no I/O.

use std::collections::{BTreeMap, BTreeSet};

use serde::Serialize;
use serde_json::Value;
use wasm_bindgen::prelude::wasm_bindgen;

use alexandria_verify::attestation::AttestationTrust;
use alexandria_verify::bundle::{self, OpenedBundle, BUNDLE_JSON_LIMITS};
use alexandria_verify::json::parse_untrusted;
use alexandria_verify::org::{self, OrganisationBacking};
use alexandria_verify::share_link;
use alexandria_verify::vc::verify::verify_credential_with_attestation;
use alexandria_verify::vc::{
    decode_credential, AcceptanceDecision, VerifiableCredential, VerificationPendingReason,
    VerificationPolicy, VerificationResult,
};
use alexandria_verify::{NullStore, VerificationStore};

/// What the input turned out to be.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum InputKind {
    /// A share link or its fragment, carrying a share file.
    ShareLink,
    /// A share file or bundle, carrying the status lists it holds.
    Bundle,
    /// One bare credential.
    Credential,
    /// An array of bare credentials.
    Credentials,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Inspection {
    kind: InputKind,
    credentials: usize,
    /// TXT names to look up, sorted and without duplicates.
    dns_names: Vec<String>,
}

/// Who stands behind a credential, as a code the page words.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "case", rename_all = "snake_case")]
pub enum Provenance {
    /// The organisation's domain lists the signing key.
    Organisation { name: String, domain: String },
    /// The credential names an organisation whose domain does not list the
    /// signing key.
    OrganisationKeyNotListed {
        key: String,
        name: Option<String>,
        domain: String,
    },
    /// The credential names an organisation, and its domain could not be
    /// checked: no DNS answer was supplied for it.
    OrganisationUnchecked {
        key: String,
        name: Option<String>,
        domain: String,
    },
    /// Names no organisation; the issuer is not the holder.
    Key { key: String },
    /// The issuer is the holder.
    SelfReported,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CredentialOutcome {
    index: usize,
    credential_id: String,
    decision: AcceptanceDecision,
    pending_reasons: Vec<VerificationPendingReason>,
    provenance: Provenance,
    status_valid_from: Option<String>,
    result: VerificationResult,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Verification {
    kind: InputKind,
    credentials: Vec<CredentialOutcome>,
}

enum Opened {
    Bundle(OpenedBundle),
    Bare(Vec<VerifiableCredential>),
}

impl Opened {
    fn credentials(&self) -> &[VerifiableCredential] {
        match self {
            Opened::Bundle(b) => &b.credentials,
            Opened::Bare(v) => v,
        }
    }

    fn store(&self) -> &dyn VerificationStore {
        match self {
            Opened::Bundle(b) => &b.store,
            Opened::Bare(_) => &NullStore,
        }
    }
}

fn open(input: &str) -> Result<(InputKind, Opened), String> {
    let input = input.trim();
    let fragment = input.split_once('#').map_or(input, |(_, f)| f);
    let (link, bytes) = if fragment.starts_with(share_link::VERSION_TAG) {
        let bytes = share_link::decode_fragment(fragment).map_err(|e| e.to_string())?;
        (true, bytes)
    } else {
        (false, input.as_bytes().to_vec())
    };
    let value = parse_untrusted(&bytes, &BUNDLE_JSON_LIMITS).map_err(|e| e.to_string())?;
    let kind_if = |k| if link { InputKind::ShareLink } else { k };
    match &value {
        Value::Object(map) if map.contains_key("format_version") => {
            let opened = bundle::open_value(&value).map_err(|e| e.to_string())?;
            Ok((kind_if(InputKind::Bundle), Opened::Bundle(opened)))
        }
        Value::Array(entries) => {
            let credentials = entries
                .iter()
                .enumerate()
                .map(|(i, entry)| credential(entry).map_err(|e| format!("credential {i}: {e}")))
                .collect::<Result<Vec<_>, _>>()?;
            Ok((kind_if(InputKind::Credentials), Opened::Bare(credentials)))
        }
        _ => Ok((
            kind_if(InputKind::Credential),
            Opened::Bare(vec![credential(&value)?]),
        )),
    }
}

fn credential(value: &Value) -> Result<VerifiableCredential, String> {
    let bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    decode_credential(&bytes).map_err(|e| e.to_string())
}

/// The TXT name to look up for a credential's organisation, if it names one.
fn dns_name(vc: &VerifiableCredential) -> Option<(String, String)> {
    let domain = vc.issuer.domain()?;
    let name = org::txt_name(domain).ok()?;
    Some((domain.to_string(), name))
}

fn provenance(
    vc: &VerifiableCredential,
    dns_answers: &BTreeMap<String, Option<Vec<String>>>,
) -> Provenance {
    let key = vc.issuer.as_str().to_string();
    if vc.issuer.id() == &vc.credential_subject.id {
        return Provenance::SelfReported;
    }
    let Some((domain, txt_name)) = dns_name(vc) else {
        return Provenance::Key { key };
    };
    let name = vc.issuer.name().map(str::to_string);
    let Some(Some(records)) = dns_answers.get(&txt_name) else {
        return Provenance::OrganisationUnchecked { key, name, domain };
    };
    let backing = org::descriptor_from_txt(&domain, records)
        .map(|descriptor| org::organisation_backing(vc, Some(&descriptor)));
    match backing {
        Ok(OrganisationBacking::Verified { name, domain }) => {
            Provenance::Organisation { name, domain }
        }
        _ => Provenance::OrganisationKeyNotListed { key, name, domain },
    }
}

/// How many credentials `input` holds and which DNS names to look up, as
/// JSON: `{"kind", "credentials", "dnsNames"}`.
#[wasm_bindgen]
pub fn inspect(input: &str) -> Result<String, String> {
    let (kind, opened) = open(input)?;
    let dns_names: BTreeSet<String> = opened
        .credentials()
        .iter()
        .filter_map(|vc| dns_name(vc).map(|(_, name)| name))
        .collect();
    serde_json::to_string(&Inspection {
        kind,
        credentials: opened.credentials().len(),
        dns_names: dns_names.into_iter().collect(),
    })
    .map_err(|e| e.to_string())
}

/// Verify every credential in `input` at `now` (RFC 3339) under the default
/// policy.
///
/// `dns_answers` is JSON mapping each name [`inspect`] returned to the TXT
/// records found there (each the concatenation of its character-strings), or
/// to `null` when the lookup failed. A name left out counts as failed.
/// `trust` is the JSON of the attestation trust inputs; without it, device
/// attestation evidence verifies as `unverifiable`.
///
/// Returns JSON: `{"kind", "credentials": [{"index", "credentialId",
/// "decision", "pendingReasons", "provenance", "statusValidFrom",
/// "result"}]}`.
#[wasm_bindgen]
pub fn verify(
    input: &str,
    now: &str,
    dns_answers: Option<String>,
    trust: Option<String>,
) -> Result<String, String> {
    let (kind, opened) = open(input)?;
    let dns_answers: BTreeMap<String, Option<Vec<String>>> = match dns_answers.as_deref() {
        None | Some("") => BTreeMap::new(),
        Some(json) => serde_json::from_str(json).map_err(|e| format!("dns answers: {e}"))?,
    };
    let trust: AttestationTrust = match trust.as_deref() {
        None | Some("") => AttestationTrust::default(),
        Some(json) => serde_json::from_str(json).map_err(|e| format!("trust: {e}"))?,
    };
    let policy = VerificationPolicy::default();
    let credentials = opened
        .credentials()
        .iter()
        .enumerate()
        .map(|(index, vc)| {
            let result =
                verify_credential_with_attestation(opened.store(), vc, now, &policy, &trust);
            CredentialOutcome {
                index,
                credential_id: result.credential_id.clone(),
                decision: result.acceptance_decision,
                pending_reasons: result.pending_reasons.clone(),
                provenance: provenance(vc, &dns_answers),
                status_valid_from: result.status_valid_from.clone(),
                result,
            }
        })
        .collect();
    serde_json::to_string(&Verification { kind, credentials }).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn vectors() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../alexandria-verify/tests/vectors")
    }

    fn decisions(out: &str) -> Vec<String> {
        let v: Value = serde_json::from_str(out).unwrap();
        v["credentials"]
            .as_array()
            .unwrap()
            .iter()
            .map(|c| c["decision"].as_str().unwrap().to_string())
            .collect()
    }

    #[test]
    fn bundle_vectors_give_the_reference_decisions() {
        for entry in std::fs::read_dir(vectors().join("bundles")).unwrap() {
            let path = entry.unwrap().path();
            let vector: Value =
                serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
            let input = vector["bundle"].to_string();
            let now = vector["verificationTime"].as_str().unwrap();
            let expected: Vec<String> = vector["expect"]
                .as_array()
                .unwrap()
                .iter()
                .map(|e| e["acceptanceDecision"].as_str().unwrap().to_string())
                .collect();
            let got = decisions(&verify(&input, now, None, None).unwrap());
            assert_eq!(got, expected, "{}", path.display());
            // The same file, carried in a share link.
            let link = share_link::link("https://example.org/verify", input.as_bytes());
            assert_eq!(
                decisions(&verify(&link, now, None, None).unwrap()),
                expected
            );
        }
    }

    #[test]
    fn bare_credential_vectors_with_no_store_give_the_reference_decision() {
        for name in [
            "01-valid",
            "02-tampered-payload",
            "05-expired",
            "11-missing-status-list",
        ] {
            let vector: Value = serde_json::from_str(
                &std::fs::read_to_string(vectors().join(format!("{name}.json"))).unwrap(),
            )
            .unwrap();
            let got = decisions(
                &verify(
                    &vector["credential"].to_string(),
                    vector["verificationTime"].as_str().unwrap(),
                    None,
                    None,
                )
                .unwrap(),
            );
            assert_eq!(
                got,
                [vector["expect"]["acceptanceDecision"].as_str().unwrap()],
                "{name}"
            );
        }
    }

    #[test]
    fn an_organisation_issuer_asks_for_its_txt_name_and_reads_the_answer() {
        let vector: Value = serde_json::from_str(
            &std::fs::read_to_string(vectors().join("20-organisation-backing-verified.json"))
                .unwrap(),
        )
        .unwrap();
        let input = vector["credential"].to_string();
        let inspected: Value = serde_json::from_str(&inspect(&input).unwrap()).unwrap();
        let names = inspected["dnsNames"].as_array().unwrap();
        assert_eq!(names.len(), 1);
        let name = names[0].as_str().unwrap();
        let descriptor: org::OrgDescriptor =
            serde_json::from_value(vector["organisationDescriptor"].clone()).unwrap();
        let answers = serde_json::json!({ name: [org::txt_value(&descriptor)] }).to_string();
        let now = vector["verificationTime"].as_str().unwrap();
        let out: Value =
            serde_json::from_str(&verify(&input, now, Some(answers), None).unwrap()).unwrap();
        assert_eq!(out["credentials"][0]["provenance"]["case"], "organisation");
        let out: Value = serde_json::from_str(&verify(&input, now, None, None).unwrap()).unwrap();
        assert_eq!(
            out["credentials"][0]["provenance"]["case"],
            "organisation_unchecked"
        );
    }
}
