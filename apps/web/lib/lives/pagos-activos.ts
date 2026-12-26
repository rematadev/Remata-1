type ConRpc = { rpc(funcion: string): PromiseLike<{ data: unknown; error: { message: string } | null }> };

/** null: no se pudo saber. Quien llama sigue con lo que ya sabía y vuelve a preguntar. */
export async function leerPagosActivos(cliente: ConRpc): Promise<boolean | null> {
  try {
    const { data, error } = await cliente.rpc('pagos_activos');
    if (!error) return data === true;
    console.error('pagos_activos falló', error.message);
  } catch (error) {
    console.error('pagos_activos falló', error);
  }
  return null;
}
