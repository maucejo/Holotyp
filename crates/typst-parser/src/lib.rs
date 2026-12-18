//! Exposes Typst's official syntax parser to TypeScript.
//!
//! The syntax tree is serialized to JSON, with UTF-16 offsets:
//!
//! ```json
//! { "kinds": ["Markup", ..], "nodes": [kind, start, end, children, ..], "errors": [["..", start, end], ..] }
//! ```
//!
//! Nodes are in prefix order: each one is followed by its `children` subtrees.
//! Buffers are exchanged through linear memory: the caller allocates the source with
//! `alloc`, and releases the result of `parse` with `dealloc`.

use std::collections::HashMap;
use std::fmt::Write;

use typst_syntax::{SyntaxKind, SyntaxNode};

/// Size of the little-endian length that precedes the JSON in a result.
const HEADER: usize = 4;

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` must come from `alloc(len)`, or from `parse` with the total size of the result.
#[no_mangle]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

/// Parses a UTF-8 source and releases it.
///
/// # Safety
/// `ptr` must come from `alloc(len)`.
#[no_mangle]
pub unsafe extern "C" fn parse(ptr: *mut u8, len: usize) -> *mut u8 {
    let source = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len));
    let json = serialize(&String::from_utf8_lossy(&source));
    let mut result = Vec::with_capacity(HEADER + json.len());
    result.extend_from_slice(&(json.len() as u32).to_le_bytes());
    result.extend_from_slice(json.as_bytes());
    Box::into_raw(result.into_boxed_slice()) as *mut u8
}

fn serialize(source: &str) -> String {
    let mut writer = Writer::default();
    writer.visit(&typst_syntax::parse(source));
    let mut nodes = String::new();
    for value in writer.nodes.iter().flatten() {
        separate(&mut nodes);
        let _ = write!(nodes, "{value}");
    }
    format!(
        r#"{{"kinds":[{}],"nodes":[{nodes}],"errors":[{}]}}"#,
        writer.kinds, writer.errors
    )
}

#[derive(Default)]
struct Writer {
    indices: HashMap<SyntaxKind, usize>,
    kinds: String,
    /// Kind, start, end and number of children.
    nodes: Vec<[usize; 4]>,
    errors: String,
    /// Current position, in UTF-16 code units.
    offset: usize,
}

impl Writer {
    fn visit(&mut self, node: &SyntaxNode) {
        let kind = self.kind(node.kind());
        let start = self.offset;
        let index = self.nodes.len();
        self.nodes.push([kind, start, start, node.children().len()]);
        if node.children().len() == 0 {
            self.offset += node.leaf_text().encode_utf16().count();
        }
        for child in node.children() {
            self.visit(child);
        }
        let end = self.offset;
        self.nodes[index][2] = end;
        if node.kind() == SyntaxKind::Error {
            for error in node.errors_and_warnings().0 {
                separate(&mut self.errors);
                self.errors.push('[');
                write_string(&mut self.errors, &error.message);
                let _ = write!(self.errors, ",{start},{end}]");
            }
        }
    }

    fn kind(&mut self, kind: SyntaxKind) -> usize {
        let next = self.indices.len();
        *self.indices.entry(kind).or_insert_with(|| {
            separate(&mut self.kinds);
            let _ = write!(self.kinds, "\"{kind:?}\"");
            next
        })
    }
}

fn separate(out: &mut String) {
    if !out.is_empty() {
        out.push(',');
    }
}

fn write_string(out: &mut String, text: &str) {
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if c < ' ' => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}
