/** Every wall starts with these. The same list, in order, as DEFAULT_TOPICS on the web. */
export const DEFAULT_TOPICS = ['Personality', 'Messages', 'Confessions', 'Memories', 'Thank you']
/** The most a wall can have. */
export const MAX_TOPICS = 12

export const startTopics = () => DEFAULT_TOPICS.map((name) => ({ name }))

/** The built-in ones first, then the owner's in the order they were added. */
export function inOrder(topics: { name: string; createdAt: Date }[]): string[] {
  const place = (n: string) => (DEFAULT_TOPICS.includes(n) ? DEFAULT_TOPICS.indexOf(n) : DEFAULT_TOPICS.length)
  return [...topics].sort((a, b) => place(a.name) - place(b.name) || a.createdAt.getTime() - b.createdAt.getTime()).map((t) => t.name)
}
