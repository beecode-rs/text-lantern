export interface TextPreprocessor {
  process(params: { text: string }): string
}
