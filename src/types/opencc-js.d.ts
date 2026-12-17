declare module 'opencc-js' {
  export type OpenCcLocale = 'cn' | 'hk' | 'tw' | 'twp' | 'jp' | 't';

  export interface ConverterOptions {
    from: OpenCcLocale;
    to: OpenCcLocale;
  }

  export type ConverterFn = (text: string) => string;

  export function Converter(options: ConverterOptions): ConverterFn;

  const OpenCC: {
    Converter: (options: ConverterOptions) => ConverterFn;
  };

  export default OpenCC;
}