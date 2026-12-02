import { createDefinition } from './lib/definition.mjs'

export function apply(ctx) {
  const registration = ctx.extensions.agents.register(createDefinition())
  return () => registration.dispose()
}