//! Multilingual UI catalogs for the web interface.
//!
//! Each language lives in `src/i18n/ui.<lang>.json` as a flat JSON object of
//! `key -> translated string`, embedded in the binary and served at `/i18n/<lang>.json`.
use anyhow::{bail, Context, Result};
use serde_json::Value;
use std::collections::BTreeSet;

pub const DEFAULT_LANGUAGE: &str = "en";

pub const UI_CATALOGS: &[(&str, &str)] = &[
    ("en", include_str!("i18n/ui.en.json")),
    ("it", include_str!("i18n/ui.it.json")),
    ("de", include_str!("i18n/ui.de.json")),
    ("es", include_str!("i18n/ui.es.json")),
    ("fr", include_str!("i18n/ui.fr.json")),
    ("pt", include_str!("i18n/ui.pt.json")),
];

pub fn is_supported(code: &str) -> bool {
    UI_CATALOGS.iter().any(|(lang, _)| *lang == code)
}

pub fn ui_catalog(code: &str) -> Option<&'static str> {
    UI_CATALOGS
        .iter()
        .find(|(lang, _)| *lang == code)
        .map(|(_, body)| *body)
}

fn placeholders(text: &str) -> BTreeSet<&str> {
    let mut out = BTreeSet::new();
    let mut rest = text;
    while let Some((_, after)) = rest.split_once('{') {
        let Some((name, tail)) = after.split_once('}') else {
            break;
        };
        if !name.is_empty() && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_') {
            out.insert(name);
        }
        rest = tail;
    }
    out
}

/// Checks that every UI translation catalog is valid JSON, has the exact same keys
/// as `ui.en.json`, and keeps the same `{placeholder}` markers.
pub fn check_ui_catalogs() -> Result<()> {
    let base_raw = ui_catalog(DEFAULT_LANGUAGE).context("Missing base UI catalog")?;
    let base_val: Value = serde_json::from_str(base_raw).context("Invalid ui.en.json")?;
    let base = base_val
        .as_object()
        .context("ui.en.json must be a JSON object")?;
    for (key, val) in base {
        if val.as_str().is_none() {
            bail!("ui.en.json: key {key} must be a string");
        }
    }

    for &(lang, raw) in UI_CATALOGS {
        if lang == DEFAULT_LANGUAGE {
            continue;
        }
        let val: Value =
            serde_json::from_str(raw).with_context(|| format!("Invalid ui.{lang}.json"))?;
        let obj = val
            .as_object()
            .with_context(|| format!("ui.{lang}.json must be a JSON object"))?;
        for (key, base_item) in base {
            let Some(other_str) = obj.get(key).and_then(Value::as_str) else {
                bail!("ui.{lang}.json: missing key {key}");
            };
            let base_str = base_item.as_str().unwrap_or("");
            if placeholders(base_str) != placeholders(other_str) {
                bail!("ui.{lang}.json: mismatched placeholders in {key}");
            }
        }
        for key in obj.keys() {
            if !base.contains_key(key) {
                bail!("ui.{lang}.json: unknown key {key}");
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ui_catalogs_are_complete() {
        check_ui_catalogs().unwrap();
    }
}
