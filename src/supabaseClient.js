import { createClient } from "@supabase/supabase-js";

// Replace these values with your own Supabase project URL and publishable key when ready.
// Note: Use the base project URL without "/rest/v1/" because supabase-js appends API paths automatically.
const SUPABASE_URL = "https://ryutperczhgommoljpov.supabase.co";
const SUPABASE_PUBLIC_KEY = "sb_publishable_5cKwKSfVba0MiMdtqgpBaA_3GqvwlHm";

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLIC_KEY);
