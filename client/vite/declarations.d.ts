declare module 'process/browser' {
  const process: NodeJS.Process;
  export default process;
}
declare module 'prismjs/prism.js' {
  import Prism from 'prismjs';
  export default Prism;
}
declare module 'react-monaco-editor/lib/index.js' {
  export * from 'react-monaco-editor';
  export { default } from 'react-monaco-editor';
}
