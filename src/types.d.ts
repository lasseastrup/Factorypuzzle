declare module '*.css';
declare module '@fontsource-variable/*';
declare module '*?worker' {
  const code: string;
  export default code;
}
