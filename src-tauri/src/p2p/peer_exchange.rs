//! Receiving peer-exchange announcements.
//!
//! An announcement names a peer and the addresses it listens on. The node
//! uses it only when the peer it names is the peer that signed it at the
//! gossip layer, and dials a bounded number of its addresses:
//! [`MAX_DIALS_PER_ANNOUNCEMENT`] from one announcement,
//! [`MAX_DIALS_PER_MINUTE`] across all of them, and the same peer again only
//! after [`REDIAL_COOLDOWN`]. [`plan_dials`] is the one place that decision
//! is made; the swarm loop dials exactly what it returns.

use std::collections::{HashMap, VecDeque};
use std::net::IpAddr;
use std::time::{Duration, Instant};

use libp2p::multiaddr::Protocol;
use libp2p::{Multiaddr, PeerId};

use super::types::PeerExchangeMessage;

/// Addresses dialled from one announcement, in the order given.
pub const MAX_DIALS_PER_ANNOUNCEMENT: usize = 8;

/// How long after dialling a peer from peer exchange before peer exchange
/// may dial it again.
pub const REDIAL_COOLDOWN: Duration = Duration::from_secs(10 * 60);

/// Dials peer exchange may start in [`DIAL_BUDGET_WINDOW`], across every
/// announcement.
pub const MAX_DIALS_PER_MINUTE: usize = 32;

/// The window [`MAX_DIALS_PER_MINUTE`] is counted over.
const DIAL_BUDGET_WINDOW: Duration = Duration::from_secs(60);

/// QUIC is dialled only where the swarm has a QUIC transport (iOS is TCP
/// only).
const QUIC_DIALABLE: bool = cfg!(any(desktop, target_os = "android"));

/// What the node does with one announcement.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum PlannedDials {
    /// The announcement does not name its signer (or names no valid
    /// peer). It is ignored: not acted on, not forwarded, and not counted
    /// against the peer that passed it on.
    NotBound,
    /// The announcement names its signer. It is forwarded, and these
    /// addresses (each ending in the named peer's `/p2p/` component) are
    /// dialled. The list may be empty.
    Bound(Vec<Multiaddr>),
}

/// What peer exchange has dialled recently: per-peer cooldowns and the
/// node-wide dial budget. One per swarm.
#[derive(Debug)]
pub struct DialRecord {
    local: PeerId,
    loopback_only: bool,
    last_dialled: HashMap<PeerId, Instant>,
    recent_dials: VecDeque<Instant>,
    budget_logged: bool,
}

impl DialRecord {
    /// `loopback_only` is the node's loopback-only fixture mode, the only
    /// mode in which loopback addresses are dialled.
    pub fn new(local: PeerId, loopback_only: bool) -> Self {
        Self {
            local,
            loopback_only,
            last_dialled: HashMap::new(),
            recent_dials: VecDeque::new(),
            budget_logged: false,
        }
    }
}

/// Decide which addresses to dial for one announcement.
///
/// `signer` is the gossip-layer author of the message (verified by
/// gossipsub before the application sees it); `is_connected` reports
/// whether the swarm already holds a connection to a peer.
pub fn plan_dials(
    signer: &PeerId,
    message: &PeerExchangeMessage,
    is_connected: impl Fn(&PeerId) -> bool,
    record: &mut DialRecord,
    now: Instant,
) -> PlannedDials {
    let Ok(named) = message.peer_id.parse::<PeerId>() else {
        return PlannedDials::NotBound;
    };
    if named != *signer {
        return PlannedDials::NotBound;
    }
    if named == record.local || is_connected(&named) {
        return PlannedDials::Bound(Vec::new());
    }

    record.forget_expired(now);
    if record.last_dialled.contains_key(&named) {
        return PlannedDials::Bound(Vec::new());
    }

    let mut dials: Vec<Multiaddr> = message
        .addresses
        .iter()
        .filter_map(|text| dialable(text, &named, record.loopback_only))
        .take(MAX_DIALS_PER_ANNOUNCEMENT)
        .collect();
    let budget = MAX_DIALS_PER_MINUTE.saturating_sub(record.recent_dials.len());
    if dials.len() > budget {
        dials.truncate(budget);
        if !record.budget_logged {
            log::debug!("Peer exchange: dial budget reached; further dials dropped this minute");
            record.budget_logged = true;
        }
    }

    if !dials.is_empty() {
        record.last_dialled.insert(named, now);
        record
            .recent_dials
            .extend(std::iter::repeat_n(now, dials.len()));
    }
    PlannedDials::Bound(dials)
}

impl DialRecord {
    /// Drop cooldowns that have run out and dials older than the budget
    /// window, so the record stays bounded by the dial budget.
    fn forget_expired(&mut self, now: Instant) {
        self.last_dialled
            .retain(|_, at| now.saturating_duration_since(*at) < REDIAL_COOLDOWN);
        while self
            .recent_dials
            .front()
            .is_some_and(|at| now.saturating_duration_since(*at) >= DIAL_BUDGET_WINDOW)
        {
            self.recent_dials.pop_front();
        }
        if self.recent_dials.len() < MAX_DIALS_PER_MINUTE {
            self.budget_logged = false;
        }
    }
}

/// The dialable form of one announced address, ending in `/p2p/<named>`,
/// or `None` if the node could never reach it.
///
/// Accepted: an IPv4 or IPv6 host over TCP, or over QUIC where the swarm
/// has QUIC, optionally through a relay circuit (`/p2p/<relay>/p2p-circuit`)
/// and optionally already ending in the named peer. The swarm has no DNS
/// transport, so DNS hosts are skipped.
fn dialable(text: &str, named: &PeerId, loopback_only: bool) -> Option<Multiaddr> {
    let addr: Multiaddr = text.parse().ok()?;
    let mut parts = addr.iter();

    let host = parts.next()?;
    let ip = match host {
        Protocol::Ip4(ip) => IpAddr::V4(ip),
        Protocol::Ip6(ip) => IpAddr::V6(ip),
        _ => return None,
    };
    if !ip_dialable(ip, loopback_only) {
        return None;
    }
    let mut out = Multiaddr::empty().with(host);

    match parts.next()? {
        Protocol::Tcp(port) if port != 0 => out.push(Protocol::Tcp(port)),
        Protocol::Udp(port) if port != 0 && QUIC_DIALABLE => match parts.next()? {
            Protocol::QuicV1 => {
                out.push(Protocol::Udp(port));
                out.push(Protocol::QuicV1);
            }
            _ => return None,
        },
        _ => return None,
    }

    let rest: Vec<Protocol<'_>> = parts.collect();
    match rest.as_slice() {
        [] => {}
        [Protocol::P2p(peer)] if peer == named => {}
        [Protocol::P2p(relay), Protocol::P2pCircuit] if relay != named => {
            out.push(Protocol::P2p(*relay));
            out.push(Protocol::P2pCircuit);
        }
        [Protocol::P2p(relay), Protocol::P2pCircuit, Protocol::P2p(peer)]
            if relay != named && peer == named =>
        {
            out.push(Protocol::P2p(*relay));
            out.push(Protocol::P2pCircuit);
        }
        _ => return None,
    }
    out.push(Protocol::P2p(*named));
    Some(out)
}

/// Unspecified, multicast and broadcast hosts are never dialled; loopback
/// only in loopback-only mode. Private-network hosts are dialled: two
/// devices in one home reach each other that way.
fn ip_dialable(ip: IpAddr, loopback_only: bool) -> bool {
    let ip = ip.to_canonical();
    if ip.is_unspecified() || ip.is_multicast() {
        return false;
    }
    if let IpAddr::V4(v4) = ip {
        if v4.is_broadcast() {
            return false;
        }
    }
    if ip.is_loopback() {
        return loopback_only;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    fn peer() -> PeerId {
        libp2p::identity::Keypair::generate_ed25519()
            .public()
            .to_peer_id()
    }

    fn announce(named: &PeerId, addresses: &[&str]) -> PeerExchangeMessage {
        PeerExchangeMessage {
            peer_id: named.to_string(),
            addresses: addresses.iter().map(|a| a.to_string()).collect(),
        }
    }

    fn dialled(named: &PeerId, addresses: &[&str]) -> PlannedDials {
        PlannedDials::Bound(
            addresses
                .iter()
                .map(|a| format!("{a}/p2p/{named}").parse().unwrap())
                .collect(),
        )
    }

    fn no_one_connected(_: &PeerId) -> bool {
        false
    }

    fn tcp_addresses(n: usize) -> Vec<String> {
        (0..n)
            .map(|i| format!("/ip4/192.168.1.{}/tcp/4001", i + 1))
            .collect()
    }

    #[test]
    fn announcement_naming_another_peer_is_not_bound() {
        let (signer, named) = (peer(), peer());
        let mut record = DialRecord::new(peer(), false);
        let plan = plan_dials(
            &signer,
            &announce(&named, &["/ip4/203.0.113.7/tcp/4001"]),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(plan, PlannedDials::NotBound);
    }

    #[test]
    fn announcement_naming_no_valid_peer_is_not_bound() {
        let signer = peer();
        let mut record = DialRecord::new(peer(), false);
        let message = PeerExchangeMessage {
            peer_id: "not-a-peer-id".into(),
            addresses: vec!["/ip4/203.0.113.7/tcp/4001".into()],
        };
        let plan = plan_dials(
            &signer,
            &message,
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(plan, PlannedDials::NotBound);
    }

    #[test]
    fn announcement_naming_its_signer_dials_its_addresses() {
        let signer = peer();
        let mut record = DialRecord::new(peer(), false);
        let addresses = ["/ip4/203.0.113.7/tcp/4001", "/ip6/2001:db8::1/tcp/4001"];
        let plan = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(plan, dialled(&signer, &addresses));
    }

    #[test]
    fn at_most_eight_addresses_are_dialled_in_the_order_given() {
        let signer = peer();
        let mut record = DialRecord::new(peer(), false);
        let all = tcp_addresses(12);
        let all: Vec<&str> = all.iter().map(String::as_str).collect();
        let plan = plan_dials(
            &signer,
            &announce(&signer, &all),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(plan, dialled(&signer, &all[..8]));
    }

    #[test]
    fn unreachable_address_forms_are_skipped() {
        let signer = peer();
        let other = peer();
        let relay = peer();
        let circuit = format!("/ip4/198.51.100.4/tcp/4001/p2p/{relay}/p2p-circuit");
        let wrong_suffix = format!("/ip4/203.0.113.9/tcp/4001/p2p/{other}");
        let addresses = [
            "not a multiaddr",
            "/ip4/0.0.0.0/tcp/4001",
            "/ip6/::/tcp/4001",
            "/ip4/224.0.0.1/tcp/4001",
            "/ip6/ff02::1/tcp/4001",
            "/ip4/255.255.255.255/tcp/4001",
            "/ip4/203.0.113.7/tcp/0",
            "/ip4/203.0.113.7/udp/4001",
            "/ip4/203.0.113.7/tcp/4001/ws",
            "/dns4/example.org/tcp/4001",
            "/unix/tmp/socket",
            &wrong_suffix,
            // Private-network addresses stay dialable: two devices in one
            // home reach each other that way.
            "/ip4/10.0.0.2/tcp/4001",
            &circuit,
        ];
        let mut record = DialRecord::new(peer(), false);
        let plan = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(
            plan,
            dialled(&signer, &["/ip4/10.0.0.2/tcp/4001", &circuit])
        );
    }

    #[test]
    fn an_address_already_naming_the_peer_is_dialled_once() {
        let signer = peer();
        let relay = peer();
        let direct = format!("/ip4/203.0.113.7/tcp/4001/p2p/{signer}");
        let circuit = format!("/ip4/198.51.100.4/tcp/4001/p2p/{relay}/p2p-circuit/p2p/{signer}");
        let mut record = DialRecord::new(peer(), false);
        let plan = plan_dials(
            &signer,
            &announce(&signer, &[&direct, &circuit]),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(
            plan,
            PlannedDials::Bound(vec![direct.parse().unwrap(), circuit.parse().unwrap()])
        );
    }

    #[test]
    fn quic_is_dialled_only_where_the_swarm_speaks_it() {
        let signer = peer();
        let quic = "/ip4/203.0.113.7/udp/4001/quic-v1";
        let mut record = DialRecord::new(peer(), false);
        let plan = plan_dials(
            &signer,
            &announce(&signer, &[quic]),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        let expected = if QUIC_DIALABLE {
            dialled(&signer, &[quic])
        } else {
            PlannedDials::Bound(vec![])
        };
        assert_eq!(plan, expected);
    }

    #[test]
    fn a_peer_is_not_redialled_inside_the_cooldown() {
        let signer = peer();
        let mut record = DialRecord::new(peer(), false);
        let addresses = ["/ip4/203.0.113.7/tcp/4001"];
        let start = Instant::now();
        let first = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut record,
            start,
        );
        assert_eq!(first, dialled(&signer, &addresses));

        let repeat = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut record,
            start + Duration::from_secs(9 * 60),
        );
        assert_eq!(repeat, PlannedDials::Bound(vec![]));

        let after = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut record,
            start + Duration::from_secs(10 * 60 + 1),
        );
        assert_eq!(after, dialled(&signer, &addresses));
    }

    #[test]
    fn dials_across_announcements_stop_at_the_per_minute_budget() {
        let mut record = DialRecord::new(peer(), false);
        let addresses = tcp_addresses(8);
        let addresses: Vec<&str> = addresses.iter().map(String::as_str).collect();
        let start = Instant::now();
        let mut total = 0;
        for _ in 0..5 {
            let signer = peer();
            match plan_dials(
                &signer,
                &announce(&signer, &addresses),
                no_one_connected,
                &mut record,
                start + Duration::from_secs(1),
            ) {
                PlannedDials::Bound(dials) => total += dials.len(),
                PlannedDials::NotBound => panic!("a signed announcement is bound"),
            }
        }
        assert_eq!(total, 32);

        // The budget refills once the window has passed.
        let signer = peer();
        let later = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut record,
            start + Duration::from_secs(62),
        );
        assert_eq!(later, dialled(&signer, &addresses));
    }

    #[test]
    fn a_connected_peer_is_not_dialled() {
        let signer = peer();
        let connected: HashSet<PeerId> = [signer].into_iter().collect();
        let mut record = DialRecord::new(peer(), false);
        let plan = plan_dials(
            &signer,
            &announce(&signer, &["/ip4/203.0.113.7/tcp/4001"]),
            |p| connected.contains(p),
            &mut record,
            Instant::now(),
        );
        assert_eq!(plan, PlannedDials::Bound(vec![]));
    }

    #[test]
    fn loopback_is_dialled_only_in_loopback_only_mode() {
        let signer = peer();
        let addresses = [
            "/ip4/127.0.0.1/tcp/4001",
            "/ip6/::1/tcp/4001",
            "/ip6/::ffff:127.0.0.1/tcp/4001",
        ];

        let mut normal = DialRecord::new(peer(), false);
        let plan = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut normal,
            Instant::now(),
        );
        assert_eq!(plan, PlannedDials::Bound(vec![]));

        let mut fixture = DialRecord::new(peer(), true);
        let plan = plan_dials(
            &signer,
            &announce(&signer, &addresses),
            no_one_connected,
            &mut fixture,
            Instant::now(),
        );
        assert_eq!(plan, dialled(&signer, &addresses));
    }

    #[test]
    fn an_announcement_of_the_local_peer_dials_nothing() {
        let local = peer();
        let mut record = DialRecord::new(local, false);
        let plan = plan_dials(
            &local,
            &announce(&local, &["/ip4/203.0.113.7/tcp/4001"]),
            no_one_connected,
            &mut record,
            Instant::now(),
        );
        assert_eq!(plan, PlannedDials::Bound(vec![]));
    }
}
