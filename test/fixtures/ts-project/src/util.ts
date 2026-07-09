// TODO(nik): replace this with a real slugify implementation
export function slugify(input: string): string {
  return input.toLowerCase().replace(/\s+/g, "-");
}
