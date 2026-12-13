declare module '*.png' {
  const path: string;
  export default path;
}

declare module '*.sql' {
  const text: string;
  export default text;
}

declare module '*.py' {
  const text: string;
  export default text;
}

declare module 'hls.js/light' {
  export {default} from 'hls.js';
}
