//! How many connections the swarm holds, and which peers are exempt.
//!
//! The caps bound the connections any one party can make this node hold.
//! Relays in the network profile, relays the person added and the person's
//! paired devices are exempt, so a busy node keeps its relay reservations
//! and device sync. Pending inbound connections are counted before the
//! remote peer is known, so that cap applies to everyone.

use std::collections::HashSet;

use libp2p::connection_limits::{Behaviour, ConnectionLimits};
use libp2p::PeerId;

/// Connection caps for one kind of device.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ConnectionCaps {
    pub established_total: u32,
    pub established_incoming: u32,
    pub established_per_peer: u32,
    pub pending_incoming: u32,
    pub pending_outgoing: u32,
}

/// Caps on a desktop: room for the gossip mesh, relay reservations and
/// the peers a desktop serves while it relays or answers fetches.
pub const DESKTOP_CONNECTION_CAPS: ConnectionCaps = ConnectionCaps {
    established_total: 256,
    established_incoming: 128,
    established_per_peer: 4,
    pending_incoming: 32,
    pending_outgoing: 64,
};

/// Caps on a phone: lower, because the device has less to spare and is
/// always a DHT client.
pub const MOBILE_CONNECTION_CAPS: ConnectionCaps = ConnectionCaps {
    established_total: 96,
    established_incoming: 48,
    established_per_peer: 4,
    pending_incoming: 16,
    pending_outgoing: 32,
};

/// Which set of caps a build uses.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PlatformProfile {
    Desktop,
    Mobile,
}

impl PlatformProfile {
    /// The profile of the platform this build targets.
    pub fn current() -> Self {
        if cfg!(mobile) {
            Self::Mobile
        } else {
            Self::Desktop
        }
    }

    pub fn caps(self) -> ConnectionCaps {
        match self {
            Self::Desktop => DESKTOP_CONNECTION_CAPS,
            Self::Mobile => MOBILE_CONNECTION_CAPS,
        }
    }
}

/// Build the connection-limit behaviour for `profile`, with `exempt` peers
/// bypassing every established and outgoing cap.
pub fn build_connection_limits(
    profile: PlatformProfile,
    exempt: impl IntoIterator<Item = PeerId>,
) -> Behaviour {
    let caps = profile.caps();
    let limits = ConnectionLimits::default()
        .with_max_pending_incoming(Some(caps.pending_incoming))
        .with_max_pending_outgoing(Some(caps.pending_outgoing))
        .with_max_established_incoming(Some(caps.established_incoming))
        .with_max_established_per_peer(Some(caps.established_per_peer))
        .with_max_established(Some(caps.established_total));
    let mut behaviour = Behaviour::new(limits);
    for peer in exempt {
        behaviour.bypass_peer_id(&peer);
    }
    behaviour
}

/// The exempt set: relays fixed at start, paired devices refreshed from
/// the database while the node runs.
#[derive(Debug, Default)]
pub struct ExemptPeers {
    relays: HashSet<PeerId>,
    paired: HashSet<PeerId>,
}

impl ExemptPeers {
    pub fn new(relays: impl IntoIterator<Item = PeerId>) -> Self {
        Self {
            relays: relays.into_iter().collect(),
            paired: HashSet::new(),
        }
    }

    /// Every exempt peer, to build the behaviour with.
    pub fn all(&self) -> Vec<PeerId> {
        self.relays.union(&self.paired).copied().collect()
    }

    /// Exempt one paired device (or a device being paired) now.
    pub fn add_paired(&mut self, peer: PeerId, behaviour: &mut Behaviour) {
        self.paired.insert(peer);
        behaviour.bypass_peer_id(&peer);
    }

    /// Make `paired` the full set of exempt paired devices. A device no
    /// longer paired loses its exemption unless it is also a relay.
    pub fn replace_paired(
        &mut self,
        paired: impl IntoIterator<Item = PeerId>,
        behaviour: &mut Behaviour,
    ) {
        let paired: HashSet<PeerId> = paired.into_iter().collect();
        for gone in self.paired.difference(&paired) {
            if !self.relays.contains(gone) {
                behaviour.remove_peer_id(gone);
            }
        }
        for peer in &paired {
            behaviour.bypass_peer_id(peer);
        }
        self.paired = paired;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn peer() -> PeerId {
        libp2p::identity::Keypair::generate_ed25519()
            .public()
            .to_peer_id()
    }

    fn limits(
        total: u32,
        incoming: u32,
        per_peer: u32,
        pending_in: u32,
        pending_out: u32,
    ) -> String {
        format!(
            "{:?}",
            ConnectionLimits::default()
                .with_max_pending_incoming(Some(pending_in))
                .with_max_pending_outgoing(Some(pending_out))
                .with_max_established_incoming(Some(incoming))
                .with_max_established_per_peer(Some(per_peer))
                .with_max_established(Some(total))
        )
    }

    #[test]
    fn each_platform_profile_builds_its_caps_and_exempt_peers() {
        for (profile, expected) in [
            (PlatformProfile::Desktop, limits(256, 128, 4, 32, 64)),
            (PlatformProfile::Mobile, limits(96, 48, 4, 16, 32)),
        ] {
            let (relay, added_relay, paired, stranger) = (peer(), peer(), peer(), peer());
            let mut behaviour = build_connection_limits(profile, [relay, added_relay, paired]);
            assert_eq!(
                format!("{:?}", behaviour.limits_mut()),
                expected,
                "{profile:?}"
            );
            for exempt in [relay, added_relay, paired] {
                assert!(behaviour.is_bypassed(&exempt), "{profile:?}");
            }
            assert!(!behaviour.is_bypassed(&stranger), "{profile:?}");
        }
    }

    #[test]
    fn this_build_uses_its_platform_profile() {
        let expected = if cfg!(mobile) {
            PlatformProfile::Mobile
        } else {
            PlatformProfile::Desktop
        };
        assert_eq!(PlatformProfile::current(), expected);
    }

    #[test]
    fn replacing_paired_devices_keeps_relays_exempt() {
        let (relay, old_device, new_device) = (peer(), peer(), peer());
        let mut exempt = ExemptPeers::new([relay]);
        let mut behaviour = build_connection_limits(PlatformProfile::Desktop, exempt.all());

        exempt.add_paired(old_device, &mut behaviour);
        assert!(behaviour.is_bypassed(&old_device));

        exempt.replace_paired([new_device], &mut behaviour);
        assert!(behaviour.is_bypassed(&relay));
        assert!(behaviour.is_bypassed(&new_device));
        assert!(!behaviour.is_bypassed(&old_device));

        // A relay that is also a paired device stays exempt when unpaired.
        exempt.replace_paired([relay], &mut behaviour);
        exempt.replace_paired([], &mut behaviour);
        assert!(behaviour.is_bypassed(&relay));
    }
}
