import {readFileSync} from 'node:fs'

// The introduction is for readers. Each level-two heading names a prompt.
const document = readFileSync(new URL('./PROMPTS.md', import.meta.url), 'utf8')
const sections = document.split('\n## ').slice(1)
export const prompts = Object.fromEntries(sections.map(section => {
  const titleEnd = section.indexOf('\n')
  return [section.slice(0, titleEnd).trim(), section.slice(titleEnd).trim()]
}))

export function teacherPrompt(style = prompts.Style) {
  return [style, prompts.Student, prompts.Lessons, prompts.Actions, prompts.Instrument].join('\n\n')
}

export const exerciseTools = [
  prompts['Exercise tools'], prompts['Red feedback'], prompts.Reuse
].join('\n\n')
