use std::path::PathBuf;

/// The app's data folder: the database, the search index, `agent.json` and the AI settings.
pub fn app_data_dir() -> PathBuf {
    dirs::data_local_dir()
        .or_else(dirs::data_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Sourcefold")
}

/// Where the Markdown files go unless another folder is picked in Settings.
pub fn default_storage_dir() -> PathBuf {
    dirs::document_dir()
        .or_else(|| dirs::home_dir().map(|home| home.join("Documents")))
        .unwrap_or_else(|| PathBuf::from("."))
        .join("Sourcefold")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_data_folder_is_sourcefold() {
        assert!(app_data_dir().ends_with("Sourcefold"));
    }
}
