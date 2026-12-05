//! A participant's interview choices on a call's encrypted room channel.
//!
//! Each person in an interview answers their own choices (transcript,
//! integrity check, camera checks, voice checks) on their own device. The
//! answer travels to everyone else in the call as one message, signed by the
//! sending node's key over the room's gossip topic, the way the interview
//! signal feed is. Each host records it against the participant it names;
//! see `commands::interview::record_remote_consent_impl` for which device may
//! answer for which participant.
//!
//! The sender re-announces its latest answer while the call runs, so a
//! device that joins later still learns it. A receiver keeps only answers
//! newer than the last one it accepted from that node.

use serde::{Deserialize, Serialize};

/// Prefix that keeps consent apart from chat, captions, audio state and the
/// signal feed on the channel.
pub(super) const PREFIX: &[u8] = b"ALXCN1";
const MAX_MEMBER_ID: usize = 128;

/// Whose choices a message carries, in terms every device in the call
/// shares: the interview's candidate, or a panel member by the id the
/// organisation gave them.
#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case", deny_unknown_fields)]
pub enum ConsentSubject {
    Candidate,
    Panelist { member_id: String },
}

/// One participant's answers. The camera and voice checks are part of the
/// integrity check, so neither is on without it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ConsentChoices {
    pub transcript: bool,
    pub integrity: bool,
    pub camera: bool,
    pub voice: bool,
}

impl ConsentChoices {
    pub fn validate(&self) -> Result<(), String> {
        if (self.camera || self.voice) && !self.integrity {
            return Err("camera and voice checks are part of the integrity check".into());
        }
        Ok(())
    }
}

impl ConsentSubject {
    fn validate(&self) -> Result<(), String> {
        match self {
            Self::Candidate => Ok(()),
            Self::Panelist { member_id }
                if !member_id.is_empty()
                    && member_id.len() <= MAX_MEMBER_ID
                    && member_id
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') =>
            {
                Ok(())
            }
            Self::Panelist { .. } => Err("a panel member id is a short token".into()),
        }
    }
}

/// An answer as the webview sees it. `sender` is the node id whose key
/// signed it, never a claim the payload makes alone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ConsentMessage {
    pub sender: String,
    pub sender_name: Option<String>,
    pub subject: ConsentSubject,
    pub choices: ConsentChoices,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Wire {
    message: ConsentMessage,
    signature: Vec<u8>,
}

fn signing_bytes(topic: &[u8], message: &ConsentMessage) -> Vec<u8> {
    let mut bytes = b"alexandria-interview-consent/1\n".to_vec();
    bytes.extend_from_slice(&(topic.len() as u64).to_be_bytes());
    bytes.extend_from_slice(topic);
    // Postcard of a struct of owned fields cannot fail.
    bytes.extend(postcard::to_stdvec(message).unwrap_or_default());
    bytes
}

/// Sign, prefix and encode `key`'s node's answer for the room with gossip
/// topic `topic`.
pub(super) fn encode(
    subject: ConsentSubject,
    choices: ConsentChoices,
    sender_name: Option<String>,
    timestamp: u64,
    key: &iroh::SecretKey,
    topic: &[u8],
) -> Result<Vec<u8>, String> {
    subject.validate()?;
    choices.validate()?;
    let message = ConsentMessage {
        sender: key.public().to_string(),
        sender_name,
        subject,
        choices,
        timestamp,
    };
    let signature = key
        .sign(&signing_bytes(topic, &message))
        .to_bytes()
        .to_vec();
    let payload = postcard::to_stdvec(&Wire { message, signature }).map_err(|e| e.to_string())?;
    Ok([PREFIX, &payload].concat())
}

/// An accepted answer from channel bytes; `None` when the bytes are
/// something else on the channel, `Err` when they claim to be an answer and
/// are not one this device accepts: malformed, or not signed for this room
/// by the node they name.
pub(super) fn receive(bytes: &[u8], topic: &[u8]) -> Option<Result<ConsentMessage, String>> {
    let payload = bytes.strip_prefix(PREFIX)?;
    Some(accept(payload, topic))
}

fn accept(payload: &[u8], topic: &[u8]) -> Result<ConsentMessage, String> {
    use ed25519_dalek::{Signature, VerifyingKey};
    let Wire { message, signature } =
        postcard::from_bytes::<Wire>(payload).map_err(|e| e.to_string())?;
    message.subject.validate()?;
    message.choices.validate()?;
    let node: [u8; 32] = hex::decode(&message.sender)
        .ok()
        .and_then(|k| k.try_into().ok())
        .ok_or("an answer names its sender's node")?;
    let node = VerifyingKey::from_bytes(&node).map_err(|e| e.to_string())?;
    let signature = Signature::from_slice(&signature).map_err(|e| e.to_string())?;
    node.verify_strict(&signing_bytes(topic, &message), &signature)
        .map_err(|_| "an answer not signed by the node it names".to_string())?;
    Ok(message)
}

#[cfg(test)]
mod tests {
    use super::*;

    const ROOM: &[u8] = b"room-topic";
    const TIME: u64 = 1_700_000_000_000;

    fn key(seed: u8) -> iroh::SecretKey {
        iroh::SecretKey::from_bytes(&[seed; 32])
    }

    fn choices() -> ConsentChoices {
        ConsentChoices {
            transcript: true,
            integrity: true,
            camera: false,
            voice: true,
        }
    }

    #[test]
    fn an_answer_round_trips_with_its_signing_node() {
        let sender = key(5);
        let bytes = encode(
            ConsentSubject::Candidate,
            choices(),
            Some("Jordan".into()),
            TIME,
            &sender,
            ROOM,
        )
        .unwrap();
        let message = receive(&bytes, ROOM).unwrap().unwrap();
        assert_eq!(message.sender, sender.public().to_string());
        assert_eq!(message.subject, ConsentSubject::Candidate);
        assert_eq!(message.choices, choices());
        assert_eq!(message.timestamp, TIME);

        let panelist = ConsentSubject::Panelist {
            member_id: "panelist-2".into(),
        };
        let bytes = encode(panelist.clone(), choices(), None, TIME, &sender, ROOM).unwrap();
        assert_eq!(receive(&bytes, ROOM).unwrap().unwrap().subject, panelist);
    }

    #[test]
    fn a_forged_replayed_or_malformed_answer_is_refused() {
        let sender = key(5);
        let bytes = encode(
            ConsentSubject::Candidate,
            choices(),
            None,
            TIME,
            &sender,
            ROOM,
        )
        .unwrap();
        // Another room's topic: a replay.
        assert!(receive(&bytes, b"other-room").unwrap().is_err());
        // The same answer re-signed by a different node but naming the first.
        let mut wire: Wire = postcard::from_bytes(&bytes[PREFIX.len()..]).unwrap();
        wire.signature = key(6)
            .sign(&signing_bytes(ROOM, &wire.message))
            .to_bytes()
            .to_vec();
        let forged = [PREFIX, &postcard::to_stdvec(&wire).unwrap()].concat();
        assert!(receive(&forged, ROOM).unwrap().is_err());
        // Choices changed after signing.
        let mut wire: Wire = postcard::from_bytes(&bytes[PREFIX.len()..]).unwrap();
        wire.message.choices.transcript = false;
        let altered = [PREFIX, &postcard::to_stdvec(&wire).unwrap()].concat();
        assert!(receive(&altered, ROOM).unwrap().is_err());
        // Truncated.
        assert!(receive(&bytes[..bytes.len() - 3], ROOM).unwrap().is_err());
        // Checks without the integrity check, or a malformed member id.
        let checks_alone = ConsentChoices {
            integrity: false,
            ..choices()
        };
        assert!(encode(
            ConsentSubject::Candidate,
            checks_alone,
            None,
            TIME,
            &sender,
            ROOM
        )
        .is_err());
        let bad_member = ConsentSubject::Panelist {
            member_id: "a b".into(),
        };
        assert!(encode(bad_member, choices(), None, TIME, &sender, ROOM).is_err());
    }

    #[test]
    fn answers_do_not_collide_with_signals_chat_captions_or_audio_state() {
        let sender = key(5);
        let consent = encode(
            ConsentSubject::Candidate,
            choices(),
            None,
            TIME,
            &sender,
            ROOM,
        )
        .unwrap();
        // The signal feed and audio state do not read an answer.
        assert!(
            super::super::interview_signal::receive(&consent, ROOM, &Default::default()).is_none()
        );
        assert!(super::super::audio_state::decode(&consent, ROOM).is_none());
        // And an answer is not read from any of theirs, nor from captions
        // or a chat message.
        let signal = super::super::interview_signal::encode(
            super::super::interview_signal::InterviewSignal::SecondVoice,
            None,
            TIME,
            &sender,
            ROOM,
        )
        .unwrap();
        let audio = super::super::audio_state::encode(
            &sender,
            ROOM,
            TIME,
            super::super::audio_state::AudioState::Quiet,
        );
        let captions = [b"ALXTR1".as_slice(), b"caption payload"].concat();
        let chat = postcard::to_stdvec(&(sender.public().to_string(), "hello")).unwrap();
        for other in [signal, audio, captions, chat] {
            assert!(receive(&other, ROOM).is_none());
        }
        for prefix in [
            super::super::interview_signal::PREFIX,
            super::super::audio_state::PREFIX,
            b"ALXTR1".as_slice(),
        ] {
            assert_ne!(prefix, PREFIX);
        }
    }
}
