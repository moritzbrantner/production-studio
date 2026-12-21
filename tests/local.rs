//! Local mode (`serve --local`): one reviewer and one producer token kept between runs, and the inbox signed in
//! without asking, only for requests addressed to a loopback host.
use std::sync::Arc;

use axum::body::Body;
use axum::http::{Request, StatusCode};
use http_body_util::BodyExt;
use production_studio::auth::{Access, Config, DevTokens};
use production_studio::server::{App, router};
use production_studio::studio::Studio;
use serde_json::Value;
use tower::ServiceExt;

fn config(dir: &std::path::Path) -> Config {
    let path = dir.join("studio.toml");
    std::fs::write(
        &path,
        "[[projects]]\nid = \"asset-tooling\"\ntitle = \"Asset tooling\"\n",
    )
    .unwrap();
    Config::load(&path).unwrap()
}

async fn describe(app: &Arc<App>, host: &str) -> Value {
    let request = Request::get("/api")
        .header("host", host)
        .body(Body::empty())
        .unwrap();
    let response = router(Arc::clone(app)).oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    serde_json::from_slice(&response.into_body().collect().await.unwrap().to_bytes()).unwrap()
}

#[test]
fn local_tokens_are_kept_between_runs() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("data").join("local-tokens.json");
    let first = DevTokens::load_or_mint(&path).unwrap();
    let again = DevTokens::load_or_mint(&path).unwrap();
    assert_eq!(
        (first.reviewer.as_str(), first.producer.as_str()),
        (again.reviewer.as_str(), again.producer.as_str())
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            std::fs::metadata(&path).unwrap().permissions().mode() & 0o777,
            0o600
        );
    }
    // Anything else in the file is refused rather than overwritten.
    std::fs::write(&path, "{\"reviewer\":\"x\",\"producer\":\"y\"}").unwrap();
    assert!(DevTokens::load_or_mint(&path).is_err());
}

#[tokio::test]
async fn the_inbox_signs_in_by_itself_only_on_a_loopback_host() {
    let dir = tempfile::tempdir().unwrap();
    let tokens = DevTokens::load_or_mint(&dir.path().join("local-tokens.json")).unwrap();
    let access = Access::new(config(dir.path()), None, Some(tokens.clone())).local();
    let studio = Studio::open(&dir.path().join("data"), access.project_ids()).unwrap();
    let app = Arc::new(App::new(studio, access));
    for host in [
        "127.0.0.1:8738",
        "localhost:8738",
        "[::1]:8738",
        "LOCALHOST",
    ] {
        assert_eq!(
            describe(&app, host).await["sign_in"]["local"],
            Value::String(tokens.reviewer.clone()),
            "{host}"
        );
    }
    // A rebound DNS name or a LAN address reaches the same socket, but never gets the token.
    for host in [
        "attacker.example:8738",
        "192.168.1.5:8738",
        "127.0.0.1.attacker.example",
    ] {
        assert_eq!(
            describe(&app, host).await["sign_in"]["local"],
            Value::Null,
            "{host}"
        );
    }

    // --dev tokens are never handed out.
    let dev = Access::new(config(dir.path()), None, Some(DevTokens::mint().unwrap()));
    let studio = Studio::open(&dir.path().join("dev-data"), dev.project_ids()).unwrap();
    let app = Arc::new(App::new(studio, dev));
    assert_eq!(
        describe(&app, "127.0.0.1:8738").await["sign_in"]["local"],
        Value::Null
    );
}
