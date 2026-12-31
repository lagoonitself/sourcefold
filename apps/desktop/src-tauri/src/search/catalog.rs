//! Which files belong to which project (docs/dev/handoff-search.md, "Catalog").
//!
//! The catalog comes from the `items` and `folders` tables: the project of an item is the
//! top-level ancestor of its group, and an item with no group goes to `unsorted`.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use crate::db::Database;
use crate::service::{resolve_storage_dir, safe_storage_path};

/// Project id for sources that sit in no group.
pub const UNSORTED: &str = "unsorted";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CatalogEntry {
    pub item_id: String,
    pub project_id: String,
    pub folder_id: String,
    /// May be empty; the indexer then uses the file's own title.
    pub title: String,
    pub kind: String,
    pub url: Option<String>,
    pub path: PathBuf,
}

#[derive(Debug, Clone)]
pub struct Catalog {
    pub entries: Vec<CatalogEntry>,
}

impl Catalog {
    /// Searchable sources per project.
    pub fn counts(&self) -> HashMap<String, usize> {
        let mut out: HashMap<String, usize> = HashMap::new();
        for entry in &self.entries {
            *out.entry(entry.project_id.clone()).or_insert(0) += 1;
        }
        out
    }
}

enum Lookup {
    Project(String),
    Unsorted,
    Deleted,
}

/// The top-level ancestor of a group. A group that isn't in the table at all is "no group"; one
/// that sits under a deleted folder is gone with it.
fn project_of(folder_id: &str, folders: &HashMap<String, (Option<String>, bool)>) -> Lookup {
    let mut current = folder_id.to_string();
    let mut visited: HashSet<String> = HashSet::new();
    loop {
        let Some((parent, deleted)) = folders.get(&current) else {
            return if visited.is_empty() { Lookup::Unsorted } else { Lookup::Project(current) };
        };
        if *deleted {
            return Lookup::Deleted;
        }
        if !visited.insert(current.clone()) {
            // A loop in the table: treat the repeated folder as the top.
            return Lookup::Project(current);
        }
        match parent {
            Some(parent_id) if !parent_id.is_empty() => {
                if !folders.contains_key(parent_id) {
                    // The parent is missing; this folder is as high as the table goes.
                    return Lookup::Project(current);
                }
                current = parent_id.clone();
            }
            _ => return Lookup::Project(current),
        }
    }
}

fn is_text_path(path: &str) -> bool {
    !path.to_ascii_lowercase().ends_with(".docx")
}

/// `safe_storage_path` for many files: each folder is resolved once instead of every file.
struct PathChecker<'a> {
    root: &'a Path,
    real_root: Option<PathBuf>,
    /// Whether a folder (as written) really is inside the storage folder.
    inside: HashMap<PathBuf, bool>,
}

impl<'a> PathChecker<'a> {
    fn new(root: &'a Path) -> Self {
        Self { root, real_root: root.canonicalize().ok(), inside: HashMap::new() }
    }

    fn check(&mut self, storage_path: &str) -> Option<PathBuf> {
        let relative = Path::new(storage_path);
        let plain = !storage_path.is_empty()
            && relative.components().all(|c| matches!(c, std::path::Component::Normal(_)));
        if plain {
            let full = self.root.join(relative);
            // A regular file is where its folder is; links and missing files take the slow way.
            if std::fs::symlink_metadata(&full).is_ok_and(|m| m.is_file()) {
                if let (Some(real_root), Some(dir)) = (&self.real_root, full.parent()) {
                    let inside = match self.inside.get(dir) {
                        Some(inside) => *inside,
                        None => {
                            let inside = dir.canonicalize().is_ok_and(|d| d.starts_with(real_root));
                            self.inside.insert(dir.to_path_buf(), inside);
                            inside
                        }
                    };
                    return inside.then_some(full);
                }
            }
        }
        safe_storage_path(self.root, storage_path)
    }
}

/// The catalog with `root` as the storage folder.
pub fn build_in(db: &Database, root: &Path) -> Result<Catalog, String> {
    let folder_rows = db.search_folder_rows().map_err(|e| e.to_string())?;
    let folders: HashMap<String, (Option<String>, bool)> = folder_rows
        .into_iter()
        .map(|(id, parent, deleted_at)| (id, (parent, deleted_at.is_some())))
        .collect();
    let items = db.search_item_rows().map_err(|e| e.to_string())?;
    let mut paths = PathChecker::new(root);
    let mut entries = Vec::new();
    for (id, folder_id, kind, title, url, storage_path) in items {
        if !is_text_path(&storage_path) {
            continue;
        }
        let project_id = match project_of(&folder_id, &folders) {
            Lookup::Project(id) => id,
            Lookup::Unsorted => UNSORTED.to_string(),
            Lookup::Deleted => continue,
        };
        let Some(path) = paths.check(&storage_path) else { continue };
        entries.push(CatalogEntry {
            item_id: id,
            project_id,
            folder_id,
            title,
            kind,
            url,
            path,
        });
    }
    Ok(Catalog { entries })
}

pub fn build(db: &Database) -> Result<Catalog, String> {
    build_in(db, &resolve_storage_dir(db))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table(rows: &[(&str, Option<&str>, bool)]) -> HashMap<String, (Option<String>, bool)> {
        rows.iter()
            .map(|(id, parent, deleted)| (id.to_string(), (parent.map(String::from), *deleted)))
            .collect()
    }

    fn id_of(lookup: Lookup) -> String {
        match lookup {
            Lookup::Project(id) => id,
            Lookup::Unsorted => "<unsorted>".into(),
            Lookup::Deleted => "<deleted>".into(),
        }
    }

    #[test]
    fn the_project_is_the_top_level_ancestor() {
        let folders = table(&[
            ("inbox", None, false),
            ("general", Some("inbox"), false),
            ("proj", None, false),
            ("group", Some("proj"), false),
            ("sub", Some("group"), false),
            ("gone", None, true),
            ("under-gone", Some("gone"), false),
        ]);
        assert_eq!(id_of(project_of("general", &folders)), "inbox");
        assert_eq!(id_of(project_of("group", &folders)), "proj");
        assert_eq!(id_of(project_of("sub", &folders)), "proj");
        assert_eq!(id_of(project_of("proj", &folders)), "proj");
        assert_eq!(id_of(project_of("nope", &folders)), "<unsorted>");
        assert_eq!(id_of(project_of("", &folders)), "<unsorted>");
        assert_eq!(id_of(project_of("under-gone", &folders)), "<deleted>");
    }

    #[test]
    fn a_loop_in_the_folder_table_ends() {
        let folders = table(&[("a", Some("b"), false), ("b", Some("a"), false)]);
        let id = id_of(project_of("a", &folders));
        assert!(id == "a" || id == "b");
    }
}
