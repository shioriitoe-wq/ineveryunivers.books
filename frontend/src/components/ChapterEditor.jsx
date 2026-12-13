import RichTextEditor from "./RichTextEditor";

// Compatibility adapter: BookStructure keeps its existing value/onChange API.
export default function ChapterEditor({ value, onChange }) {
  return (
    <RichTextEditor
      value={value}
      onChange={onChange}
      placeholder="Sem napiš nebo vlož text kapitoly..."
      minHeight={430}
      ariaLabel="Text kapitoly"
      className="chapter-editor"
    />
  );
}
