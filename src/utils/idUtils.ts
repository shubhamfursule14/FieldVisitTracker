/**
 * Generates a collision-resistant unique identifier for local visit records
 * without requiring native crypto polyfills.
 */
export function generateVisitId(): string {
  const timestamp = Date.now().toString(36);
  const randomPartA = Math.random().toString(36).slice(2, 8);
  const randomPartB = Math.random().toString(36).slice(2, 8);
  return `visit_${timestamp}_${randomPartA}${randomPartB}`;
}
