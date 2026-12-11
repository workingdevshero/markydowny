//! Exporting a document (File > Export): which file the Save panel's answer names, and writing
//! it. The page makes the file (a web page or a Word document); PDF is printing, so never here.
//!
//! Kept free of Tauri types, like `save.rs`, so it can be tested on a temporary directory.
//!
//! * The file always has the export's extension: a name typed without it (or with another one)
//!   gets it added, so an export can never land on the markdown file it came from.
//! * An existing file is replaced only when the Save panel asked about replacing that very
//!   file, as a new document's first save does (`save::save_new`).

use std::path::{Path, PathBuf};

use crate::save::{self, SaveError};

/// What an export makes: the Save panel's file type.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ExportFormat {
    /// The file type's name in the Save panel.
    pub label: &'static str,
    /// Its extensions, the first the one an export is given.
    pub extensions: &'static [&'static str],
}

/// The format the page asks for (`"html"` or `"docx"`), or `None`.
pub fn format(id: &str) -> Option<ExportFormat> {
    match id {
        "html" => Some(ExportFormat {
            label: "Web Page",
            extensions: &["html", "htm"],
        }),
        "docx" => Some(ExportFormat {
            label: "Word Document",
            extensions: &["docx"],
        }),
        _ => None,
    }
}

/// The file to write for `picked` (the Save panel's answer), and whether it may be replaced:
/// `picked` itself when it has one of `format`'s extensions (the panel asked about replacing
/// it), otherwise `picked` with the format's extension added (which the panel didn't ask about,
/// so an existing file there is left alone).
pub fn export_path(picked: &Path, format: ExportFormat) -> (PathBuf, bool) {
    let has_extension = picked
        .extension()
        .map(|ext| ext.to_string_lossy().to_lowercase())
        .is_some_and(|ext| format.extensions.contains(&ext.as_str()));
    if has_extension {
        return (picked.to_path_buf(), true);
    }
    let mut name = picked.file_name().unwrap_or_default().to_os_string();
    name.push(".");
    name.push(format.extensions[0]);
    (picked.with_file_name(name), false)
}

/// Writes the export `content` to `path` (`replace`: as `export_path` says).
pub fn write_export(path: &Path, content: &[u8], replace: bool) -> Result<(), SaveError> {
    save::save_new_bytes(path, content, replace)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn html() -> ExportFormat {
        format("html").unwrap()
    }

    fn docx() -> ExportFormat {
        format("docx").unwrap()
    }

    #[test]
    fn formats_are_html_and_docx_only() {
        assert_eq!(html().extensions[0], "html");
        assert_eq!(docx().extensions, &["docx"]);
        assert_eq!(format("pdf"), None);
        assert_eq!(format("md"), None);
    }

    #[test]
    fn a_name_with_the_extension_is_the_file_the_panel_asked_about() {
        let dir = Path::new("notes");
        assert_eq!(
            export_path(&dir.join("README.html"), html()),
            (dir.join("README.html"), true)
        );
        assert_eq!(
            export_path(&dir.join("README.HTM"), html()),
            (dir.join("README.HTM"), true)
        );
        assert_eq!(
            export_path(&dir.join("Report.DOCX"), docx()),
            (dir.join("Report.DOCX"), true)
        );
    }

    #[test]
    fn any_other_name_gets_the_extension_added() {
        let dir = Path::new("notes");
        assert_eq!(
            export_path(&dir.join("README"), docx()),
            (dir.join("README.docx"), false)
        );
        // Never the markdown file it came from.
        assert_eq!(
            export_path(&dir.join("README.md"), html()),
            (dir.join("README.md.html"), false)
        );
        assert_eq!(
            export_path(&dir.join("v1.2"), docx()),
            (dir.join("v1.2.docx"), false)
        );
    }

    #[test]
    fn writes_a_new_file_and_replaces_only_when_asked() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("README.docx");
        write_export(&file, &[0x50, 0x4b, 3, 4, 0, 0xff], false).unwrap();
        assert_eq!(fs::read(&file).unwrap(), vec![0x50, 0x4b, 3, 4, 0, 0xff]);

        assert!(matches!(
            write_export(&file, b"other", false),
            Err(SaveError::Refused { .. })
        ));
        assert_eq!(fs::read(&file).unwrap(), vec![0x50, 0x4b, 3, 4, 0, 0xff]);

        write_export(&file, b"<!DOCTYPE html>", true).unwrap();
        assert_eq!(fs::read(&file).unwrap(), b"<!DOCTYPE html>");
        // Nothing else is left in the folder (no temporary file).
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }
}
