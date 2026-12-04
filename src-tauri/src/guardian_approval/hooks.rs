//! What each kind does on the ward's device when its request settles. Runs
//! in the transaction that settles it, so it only changes local state;
//! anything that needs the network (a store to void, a grant to sign and
//! send) is picked up by the pass that already does that work.

use chrono::{DateTime, Utc};
use rusqlite::Connection;

use super::{ApprovalError, GuardianRequestKind, WardApproval};

pub(super) fn settled(
    conn: &Connection,
    request: &WardApproval,
    now: DateTime<Utc>,
) -> Result<(), ApprovalError> {
    let _ = now;
    match request.kind {
        // The rules in `crate::ai_access` read the queue at every send.
        GuardianRequestKind::AiConnection => Ok(()),
        GuardianRequestKind::RecordDestination => {
            crate::record_sending::destination_requests::settled(conn, request)
                .map_err(|e| ApprovalError::Database(e.to_string()))
        }
        GuardianRequestKind::OrgGrant => super::grants::settled(conn, request),
    }
}
