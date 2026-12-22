
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js/+esm';

const SUPABASE_URL = 'https://nriunwpbtmbznejvtado.supabase.co';

const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_EiX2ynbZKyJOTkSN5jT89A_MfW_npLf';

export const supabase = createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
        auth: {
            autoRefreshToken: true,
            persistSession: true,
            detectSessionInUrl: true
        }
    }
);
