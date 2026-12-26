import type { CiudadBolivia } from '@/lib/supabase/types';

export type AuthFlowStep = 'phone' | 'verify' | 'complete-profile';

export type UserProfile = {
  id: string;
  phone: string | null;
  fullName: string;
  nombre: string | null;
  apellido: string | null;
  email: string | null;
  ciudad: CiudadBolivia | null;
  zona: string | null;
  /** Whether perfiles_publicos exposes the phone (S6). */
  mostrarTelefono: boolean;
  /** Ruta en el bucket fotos-perfil; sin foto se ve la inicial. */
  fotoPerfil?: string | null;
  /** Slug of the user's own store; null when they have none (a store is optional). */
  storeSlug: string | null;
};

export type CurrentUser = {
  id: string;
  phone: string | null;
  profile: UserProfile | null;
};

export type CurrentUserLookup =
  | {
      status: 'authenticated';
      user: CurrentUser;
      message: null;
    }
  | {
      status: 'anonymous';
      user: null;
      message: null;
    }
  | {
      status: 'unavailable';
      user: null;
      message: string;
    };

export type AuthRedirectTarget =
  | '/perfil'
  | '/mis-subastas'
  | '/mis-ordenes'
  | '/publicar'
  | '/vender'
  | '/lives';

export type PhoneOtpActionState = {
  status: 'idle' | 'error' | 'success';
  message: string | null;
  fieldErrors: {
    phone?: string[];
  };
  nextStepHref: string | null;
  phone: string | null;
};

export type VerifyOtpActionState = {
  status: 'idle' | 'error' | 'success';
  message: string | null;
  fieldErrors: {
    phone?: string[];
    code?: string[];
  };
  redirectTo: string | null;
  requiresProfileCompletion: boolean;
};

export type StoreSlugAvailabilityState = {
  status: 'idle' | 'checking' | 'available' | 'taken' | 'invalid' | 'error';
  message: string | null;
  normalizedSlug: string;
};

export type CompleteProfileActionState = {
  status: 'idle' | 'error' | 'success';
  message: string | null;
  fieldErrors: {
    fullName?: string[];
    phone?: string[];
  };
  redirectTo: string | null;
};
