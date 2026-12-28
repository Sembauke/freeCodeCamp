// monaco-editor-webpack-plugin adds every language and editor feature to
// Monaco's bare API. Without them code has no colors, and find, folding and
// bracket matching are missing.
import 'monaco-editor/esm/vs/editor/editor.main.js';

export {
  default,
  monaco,
  MonacoDiffEditor
} from 'react-monaco-editor/lib/index.js';
