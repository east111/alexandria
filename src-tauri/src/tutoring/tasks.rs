use std::future::{poll_fn, Future};
use std::sync::Mutex;
use std::task::{Poll, Waker};

use tokio::task::{AbortHandle, JoinSet};

#[derive(Default)]
struct State {
    accepting: bool,
    tasks: JoinSet<()>,
    /// Bumped by every [`SessionTasks::open`]: which session the registry
    /// belongs to. A drain for an earlier session stops once it changes.
    epoch: u64,
    /// Drains waiting on the registry, woken when a new session opens.
    drains: Vec<Waker>,
}

#[derive(Default)]
pub(super) struct SessionTasks(Mutex<State>);

pub(super) struct TaskHandle(Option<AbortHandle>);

pub(super) struct StartupGuard<'a> {
    tasks: &'a SessionTasks,
    committed: bool,
}

impl StartupGuard<'_> {
    pub(super) fn commit(&mut self) {
        self.committed = true;
    }
}

impl Drop for StartupGuard<'_> {
    fn drop(&mut self) {
        if !self.committed {
            self.tasks.close();
        }
    }
}

impl TaskHandle {
    pub(super) fn is_finished(&self) -> bool {
        self.0.as_ref().is_none_or(|handle| handle.is_finished())
    }

    pub(super) fn abort(&self) {
        if let Some(handle) = &self.0 {
            handle.abort();
        }
    }
}

impl SessionTasks {
    pub(super) fn startup_guard(&self) -> StartupGuard<'_> {
        StartupGuard {
            tasks: self,
            committed: false,
        }
    }

    pub(super) fn open(&self) -> Result<(), String> {
        let mut state = self.0.lock().map_err(|_| "media task registry poisoned")?;
        if !state.tasks.is_empty() {
            return Err("finish media cleanup before starting another room".into());
        }
        state.accepting = true;
        state.epoch += 1;
        for drain in state.drains.drain(..) {
            drain.wake();
        }
        Ok(())
    }

    pub(super) fn is_open(&self) -> bool {
        self.0
            .lock()
            .expect("media task registry poisoned")
            .accepting
    }

    pub(super) fn spawn(&self, future: impl Future<Output = ()> + Send + 'static) -> TaskHandle {
        let mut state = self.0.lock().expect("media task registry poisoned");
        if !state.accepting {
            return TaskHandle(None);
        }
        while let Some(result) = state.tasks.try_join_next() {
            Self::report(result);
        }
        let runtime = tokio::runtime::Handle::try_current()
            .unwrap_or_else(|_| tauri::async_runtime::handle().inner().clone());
        TaskHandle(Some(state.tasks.spawn_on(future, &runtime)))
    }

    pub(super) async fn run_blocking<T: Send + 'static>(
        &self,
        work: impl FnOnce() -> T + Send + 'static,
    ) -> Result<T, String> {
        let (send, receive) = tokio::sync::oneshot::channel();
        {
            let mut state = self.0.lock().map_err(|_| "media task registry poisoned")?;
            if !state.accepting {
                return Err("media session is closing".into());
            }
            let runtime = tokio::runtime::Handle::try_current()
                .unwrap_or_else(|_| tauri::async_runtime::handle().inner().clone());
            state.tasks.spawn_blocking_on(
                move || {
                    let result = work();
                    let _ = send.send(result);
                },
                &runtime,
            );
        }
        receive
            .await
            .map_err(|_| "media initialization task did not complete".into())
    }

    pub(super) async fn shutdown(&self) {
        let closed = self.close();
        self.drain(closed).await;
    }

    /// Stops admitting work, aborts what can be aborted, and returns the
    /// session closed, for [`Self::drain`].
    pub(super) fn close(&self) -> u64 {
        let mut state = self.0.lock().expect("media task registry poisoned");
        state.accepting = false;
        state.tasks.abort_all();
        state.epoch
    }

    /// Waits until the tasks of the session `closed` have all finished, or
    /// until a later session has opened (it opens only once they have). A
    /// cleanup that runs late therefore never touches the next session: it
    /// neither closes it nor waits on its tasks.
    pub(super) async fn drain(&self, closed: u64) {
        // poll_join_next keeps unjoined tasks in the registry if this future
        // is cancelled. Never hold the synchronous mutex across an await.
        while let Some(result) = poll_fn(|cx| {
            let mut state = self.0.lock().expect("media task registry poisoned");
            if state.epoch != closed {
                return Poll::Ready(None);
            }
            let polled = state.tasks.poll_join_next(cx);
            if polled.is_pending() && !state.drains.iter().any(|w| w.will_wake(cx.waker())) {
                state.drains.push(cx.waker().clone());
            }
            polled
        })
        .await
        {
            Self::report(result);
        }
    }

    fn report(result: Result<(), tokio::task::JoinError>) {
        if let Err(error) = result {
            if !error.is_cancelled() {
                log::warn!("media task failed: {error}");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::sync::oneshot;

    #[tokio::test]
    async fn cleanup_waits_for_native_initialization_after_caller_cancellation() {
        let tasks = SessionTasks::default();
        tasks.open().expect("open");
        let (started, ready) = oneshot::channel();
        let (release, released) = oneshot::channel();
        let mut request = Box::pin(tasks.run_blocking(move || {
            started.send(()).expect("native init starts");
            released.blocking_recv().expect("native init release");
            42
        }));
        assert!(futures::poll!(&mut request).is_pending());
        ready.await.expect("native init running");
        drop(request);
        let mut cleanup = Box::pin(tasks.shutdown());
        assert!(futures::poll!(&mut cleanup).is_pending());
        assert!(tasks.open().is_err());
        release.send(()).expect("finish native init");
        cleanup.await;
        tasks
            .open()
            .expect("next session after native init finished");
    }

    #[tokio::test]
    async fn native_callback_thread_can_register_owned_work() {
        let tasks = Arc::new(SessionTasks::default());
        tasks.open().expect("open");
        let callback_tasks = tasks.clone();
        let (started, ready) = oneshot::channel();
        std::thread::spawn(move || {
            callback_tasks.spawn(async move {
                started.send(()).expect("native callback work");
            });
        })
        .join()
        .expect("native callback thread");
        ready.await.expect("task ran on app runtime");
        tasks.shutdown().await;
    }

    #[tokio::test]
    async fn abandoned_startup_closes_admission_and_keeps_tasks_joinable() {
        let tasks = SessionTasks::default();
        tasks.open().expect("open");
        let (owner, released) = oneshot::channel::<()>();
        {
            let _startup = tasks.startup_guard();
            tasks.spawn(async move {
                let _owner = owner;
                std::future::pending::<()>().await;
            });
        }
        assert!(!tasks.is_open());
        assert!(tasks.open().is_err());
        tasks.shutdown().await;
        assert!(released.await.is_err());
        tasks.open().expect("reopen");
        {
            let mut startup = tasks.startup_guard();
            startup.commit();
        }
        assert!(tasks.is_open());
    }

    #[tokio::test]
    async fn shutdown_joins_children_and_rejects_late_spawns() {
        let tasks = Arc::new(SessionTasks::default());
        tasks.open().expect("open");
        let (owner, mut released) = oneshot::channel::<()>();
        let (started, ready) = oneshot::channel();
        let children = tasks.clone();
        tasks.spawn(async move {
            children.spawn(async move {
                let _owner = owner;
                std::future::pending::<()>().await;
            });
            started.send(()).expect("signal child registered");
        });
        ready.await.expect("child registered");
        tasks.shutdown().await;
        assert!(matches!(
            released.try_recv(),
            Err(oneshot::error::TryRecvError::Closed)
        ));
        let (late, late_receiver) = oneshot::channel();
        tasks.spawn(async move {
            late.send(()).expect("must not run");
        });
        assert!(late_receiver.await.is_err());
        assert!(!tasks.is_open());
        tasks.open().expect("reopen only after drain");
    }

    #[tokio::test]
    async fn a_late_drain_never_closes_or_waits_on_the_session_opened_after_it() {
        let tasks = SessionTasks::default();
        tasks.open().expect("first session");
        let closed = tasks.close();
        // The next session opens before the first session's cleanup runs.
        tasks.open().expect("second session");
        let (owner, released) = oneshot::channel::<()>();
        tasks.spawn(async move {
            let _owner = owner;
            std::future::pending::<()>().await;
        });

        tokio::time::timeout(std::time::Duration::from_secs(5), tasks.drain(closed))
            .await
            .expect("the drain returns without waiting on the second session");

        assert!(tasks.is_open(), "the second session still admits work");
        tasks.shutdown().await;
        assert!(released.await.is_err());
    }

    #[tokio::test]
    async fn a_drain_finishes_once_the_slow_task_of_its_session_has() {
        let tasks = Arc::new(SessionTasks::default());
        tasks.open().expect("first session");
        let (release, released) = std::sync::mpsc::channel::<()>();
        let (started, running) = oneshot::channel();
        let native = {
            let tasks = tasks.clone();
            tokio::spawn(async move {
                tasks
                    .run_blocking(move || {
                        let _ = started.send(());
                        let _ = released.recv();
                    })
                    .await
            })
        };
        running.await.expect("native work started");
        let closed = tasks.close();
        let drain = {
            let tasks = tasks.clone();
            tokio::spawn(async move { tasks.drain(closed).await })
        };

        release.send(()).expect("finish native work");
        native.await.expect("join").expect("native work ran");
        tokio::time::timeout(std::time::Duration::from_secs(5), drain)
            .await
            .expect("the drain finishes once the slow task has")
            .expect("join");
        tasks.open().expect("next session");
        assert!(tasks.is_open());
    }

    #[tokio::test]
    async fn a_drain_still_waiting_when_the_next_session_opens_returns_and_leaves_it_open() {
        let tasks = Arc::new(SessionTasks::default());
        tasks.open().expect("first session");
        let (release, released) = std::sync::mpsc::channel::<()>();
        let (started, running) = oneshot::channel();
        let native = {
            let tasks = tasks.clone();
            tokio::spawn(async move {
                tasks
                    .run_blocking(move || {
                        let _ = started.send(());
                        let _ = released.recv();
                    })
                    .await
            })
        };
        running.await.expect("native work started");
        let closed = tasks.close();
        // A late cleanup starts waiting first ...
        let late = {
            let tasks = tasks.clone();
            tokio::spawn(async move { tasks.drain(closed).await })
        };
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        assert!(!late.is_finished());
        // ... then another cleanup joins the slow task and the next session
        // opens.
        let joined = {
            let tasks = tasks.clone();
            tokio::spawn(async move { tasks.drain(closed).await })
        };
        tokio::time::sleep(std::time::Duration::from_millis(50)).await;
        release.send(()).expect("finish native work");
        native.await.expect("join").expect("native work ran");
        tokio::time::timeout(std::time::Duration::from_secs(5), joined)
            .await
            .expect("the second cleanup finishes")
            .expect("join");
        tasks.open().expect("next session");

        tokio::time::timeout(std::time::Duration::from_secs(5), late)
            .await
            .expect("the late cleanup stops once the next session opens")
            .expect("join");
        assert!(tasks.is_open(), "the next session still admits work");
    }

    #[tokio::test]
    async fn interrupted_cleanup_keeps_tasks_and_blocks_reopen() {
        let tasks = SessionTasks::default();
        tasks.open().expect("open");
        let (owner, released) = oneshot::channel::<()>();
        tasks.spawn(async move {
            let _owner = owner;
            std::future::pending::<()>().await;
        });
        {
            let mut cleanup = Box::pin(tasks.shutdown());
            assert!(futures::poll!(&mut cleanup).is_pending());
        }
        assert!(!tasks.is_open());
        assert!(tasks.open().is_err());
        tasks.shutdown().await;
        assert!(released.await.is_err());
        tasks.open().expect("cleanup retry drained tasks");
    }
}
