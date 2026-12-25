import { stop } from './cloudflare.js'

/** @param {string} supabaseUrl what SUPABASE_URL says. Nothing else may be asked with our key. */
export function projectIn(supabaseUrl) {
  const project = /^https:\/\/([a-z\d]+)\.supabase\.co\/?$/.exec(supabaseUrl.trim())?.[1]
  return project ?? stop("SUPABASE_URL isn't right: it must look like https://yourproject.supabase.co")
}
