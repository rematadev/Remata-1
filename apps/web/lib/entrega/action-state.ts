export type EntregaActionState = {
  status: 'idle' | 'error' | 'success';
  message: string | null;
};

export const initialEntregaActionState: EntregaActionState = {
  status: 'idle',
  message: null,
};
