//! SagaTree desktop shell — boots the Vite SPA and the Node/Hono host sidecar on loopback.
//! Location: src-tauri/src/lib.rs

use std::io::{BufRead, BufReader};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::Duration;

use tauri::{AppHandle, Manager, RunEvent, State};

struct HostSidecar(Mutex<Option<Child>>);

fn resolve_sidecar_script(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("resources").join("host-sidecar.mjs");
        if bundled.is_file() {
            return Some(bundled);
        }
        let flat = resource_dir.join("host-sidecar.mjs");
        if flat.is_file() {
            return Some(flat);
        }
    }

    // Dev / repo checkout: script next to this crate.
    let dev = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources/host-sidecar.mjs");
    if dev.is_file() {
        return Some(dev);
    }
    None
}

fn resolve_repo_root(app: &AppHandle) -> PathBuf {
    if let Ok(resource_dir) = app.path().resource_dir() {
        if resource_dir.join("server/src/bootstrap/main.ts").is_file() {
            return resource_dir;
        }
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn resolve_sidecar_port() -> u16 {
    if let Ok(raw) = std::env::var("SAGATREE_SIDECAR_PORT") {
        if let Ok(parsed) = raw.trim().parse::<u16>() {
            if parsed > 0 {
                return parsed;
            }
        }
    }
    // Reserve an ephemeral free loopback port; drop listener immediately so Node can bind it.
    // host-sidecar.mjs handles any rare bind race with fallback / strict exit code 4.
    TcpListener::bind("127.0.0.1:0")
        .and_then(|listener| listener.local_addr())
        .map(|addr| addr.port())
        .unwrap_or(0)
}

fn spawn_host_sidecar(app: &AppHandle) -> Option<Child> {
    let script = match resolve_sidecar_script(app) {
        Some(path) => path,
        None => {
            eprintln!("sagatree-desktop: host-sidecar.mjs missing — SPA-only mode");
            return None;
        }
    };

    let repo_root = resolve_repo_root(app);
    let data_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| repo_root.join(".sagatree-desktop-data"));
    let port = resolve_sidecar_port();

    // Never invoke via shell; pass only non-secret config. host-sidecar.mjs manages
    // the local Better Auth secret inside SAGATREE_DATA_DIR with mode 0600.
    let mut child = match Command::new("node")
        .arg(&script)
        .env("SAGATREE_DATA_DIR", &data_dir)
        .env("SAGATREE_REPO_ROOT", &repo_root)
        .env("SAGATREE_SIDECAR_PORT", port.to_string())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(err) => {
            eprintln!("sagatree-desktop: failed to spawn host sidecar: {err}");
            return None;
        }
    };

    if let Some(stdout) = child.stdout.take() {
        thread::spawn(move || {
            let reader = BufReader::new(stdout);
            for line in reader.lines().flatten() {
                eprintln!("sagatree-host: {line}");
            }
        });
    }
    if let Some(stderr) = child.stderr.take() {
        thread::spawn(move || {
            let reader = BufReader::new(stderr);
            for line in reader.lines().flatten() {
                eprintln!("sagatree-host-err: {line}");
            }
        });
    }

    // Brief settle so immediate boot failures (missing node / bad config) surface in logs.
    thread::sleep(Duration::from_millis(150));
    match child.try_wait() {
        Ok(Some(status)) => {
            eprintln!("sagatree-desktop: host sidecar exited early ({status}) — SPA continues");
            None
        }
        Ok(None) => Some(child),
        Err(err) => {
            eprintln!("sagatree-desktop: host sidecar status check failed: {err}");
            #[cfg(not(windows))]
            {
                let _ = child.kill();
                let _ = child.wait();
            }
            None
        }
    }
}

fn stop_host_sidecar(state: &HostSidecar) {
    if let Ok(mut guard) = state.0.lock() {
        if let Some(mut child) = guard.take() {
            #[cfg(unix)]
            {
                // Send SIGTERM first and wait longer than host-sidecar.mjs's own 3s force-kill
                // timer so the wrapper always finishes terminating its grandchild host before we
                // fall back to SIGKILL.
                let pid = child.id().to_string();
                let _ = Command::new("kill").args(["-TERM", &pid]).status();
                let deadline = std::time::Instant::now() + Duration::from_secs(5);
                while std::time::Instant::now() < deadline {
                    match child.try_wait() {
                        Ok(Some(_)) => return,
                        Ok(None) => thread::sleep(Duration::from_millis(50)),
                        Err(_) => break,
                    }
                }
            }
            #[cfg(windows)]
            {
                // Kill the full process tree (/T) so host-sidecar.mjs's grandchild server/ host
                // never stays alive holding the loopback port or SQLite WAL lock.
                let pid = child.id().to_string();
                let _ = Command::new("taskkill").args(["/PID", &pid, "/T", "/F"]).status();
                let _ = child.wait();
                return;
            }
            #[cfg(not(windows))]
            {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(HostSidecar(Mutex::new(None)))
        .setup(|app| {
            let child = spawn_host_sidecar(app.handle());
            if let Ok(mut guard) = app.state::<HostSidecar>().0.lock() {
                *guard = child;
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building SagaTree desktop application")
        .run(|app_handle, event| {
            if matches!(event, RunEvent::Exit) {
                let state: State<'_, HostSidecar> = app_handle.state();
                stop_host_sidecar(&state);
            }
        });
}
