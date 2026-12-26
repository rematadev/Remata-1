'use client';

import { startTransition, useActionState, useMemo } from 'react';
import { useForm, type FieldErrors, type Resolver } from 'react-hook-form';
import { PagoOrden } from '@/components/pagos/pago-orden';
import { confirmarEntrega, proponerEntrega } from '@/lib/entrega/actions';
import { initialEntregaActionState, type EntregaActionState } from '@/lib/entrega/action-state';
import { derivarAccionCoordinacion } from '@/lib/entrega/pasos';
import {
  crearFormularioEntregaSchema,
  horarioLocalAIso,
  type FormularioEntregaValores,
} from '@/lib/entrega/schemas';
import { formatHorarioEntrega, MODALIDAD_ENTREGA_LABELS, type CoordinacionEntrega } from '@/lib/entrega/types';
import type { EstadoOrden } from '@/lib/supabase/types';

type CoordinacionEntregaPanelProps = {
  /** null en mock mode: las acciones devuelven un error claro. */
  ordenId: string | null;
  /** Ausente en las órdenes de un live. */
  subastaId?: string;
  /** La orden ya está pagada: no se habla de pago. */
  pagada?: boolean;
  /** La orden se pagó con QR y la página muestra la recepción. */
  conRecepcion?: boolean;
  /** La recepción ya dice cuál es el siguiente paso. */
  ocultarPaso?: boolean;
  usuarioId: string;
  esComprador: boolean;
  estado: EstadoOrden;
  coordinacion: CoordinacionEntrega | null;
};

export function CoordinacionEntregaPanel({
  ordenId,
  subastaId,
  usuarioId,
  esComprador,
  estado,
  coordinacion,
  pagada = false,
  conRecepcion,
  ocultarPaso,
}: CoordinacionEntregaPanelProps) {
  const accion = derivarAccionCoordinacion({ estado, coordinacion, usuarioId, esComprador });

  return (
    <>
    {!ocultarPaso && (
    <section id="coordinacion" className="scroll-mt-20 rounded-2xl border border-remata-orange/15 bg-remata-peach/30 p-5">
      <h2 className="text-base font-bold text-remata-ink">Tu siguiente paso</h2>
      <p className="mt-2 text-sm leading-relaxed text-remata-stone">{textoSiguientePaso(accion, esComprador, pagada)}</p>

      {coordinacion && (
        <PropuestaActual coordinacion={coordinacion} usuarioId={usuarioId} esComprador={esComprador} />
      )}

      {accion === 'confirmar' && coordinacion && (
        <ConfirmarHorarioForm ordenId={ordenId} subastaId={subastaId} revision={coordinacion.revision} />
      )}

      {(accion === 'proponer' || accion === 'confirmar' || accion === 'esperar_confirmacion') && (
        <PropuestaForm
          ordenId={ordenId}
          subastaId={subastaId}
          esComprador={esComprador}
          coordinacion={coordinacion}
          titulo={accion === 'proponer' ? 'Proponer entrega' : 'Proponer otro horario'}
        />
      )}
    </section>
    )}
    {/* Las órdenes de un live nacen pagadas: solo se paga acá una subasta. */}
    {esComprador && subastaId && ordenId && <PagoOrden ordenId={ordenId} estado={estado} usuarioId={usuarioId} conRecepcion={conRecepcion} />}
    </>
  );
}

function textoSiguientePaso(accion: ReturnType<typeof derivarAccionCoordinacion>, esComprador: boolean, pagada: boolean): string {
  switch (accion) {
    case 'proponer':
      return 'Elegí si querés delivery o pickup y proponé una fecha y hora de entrega.';
    case 'esperar_propuesta':
      return 'El comprador va a proponer cómo y cuándo recibir el producto. Te vamos a avisar.';
    case 'confirmar':
      return esComprador
        ? 'El vendedor propuso otro horario. Confirmalo o proponé uno nuevo.'
        : 'El comprador propuso un horario. Confirmalo o proponé otro.';
    case 'esperar_confirmacion':
      return 'Tu propuesta está enviada. Falta que la otra parte la confirme.';
    case 'confirmada':
      return pagada
        ? 'Ambas partes confirmaron el horario. Ya está pagada: solo falta la entrega.'
        : 'Ambas partes confirmaron el horario. El siguiente paso es el pago.';
    case 'cerrada':
      return 'Esta orden ya no está en coordinación.';
  }
}

function PropuestaActual({
  coordinacion,
  usuarioId,
  esComprador,
}: {
  coordinacion: CoordinacionEntrega;
  usuarioId: string;
  esComprador: boolean;
}) {
  const propuestoPorMi = coordinacion.propuestoPor === usuarioId;
  const propuestoPor = propuestoPorMi ? 'Vos' : esComprador ? 'El vendedor' : 'El comprador';

  return (
    <dl className="mt-3 flex flex-col gap-1.5 rounded-xl bg-white p-3 text-sm">
      <div className="flex justify-between gap-2">
        <dt className="text-remata-stone">Modalidad</dt>
        <dd className="text-right font-medium text-remata-ink">{MODALIDAD_ENTREGA_LABELS[coordinacion.modalidad]}</dd>
      </div>
      {coordinacion.direccion && (
        <div className="flex justify-between gap-2">
          <dt className="text-remata-stone">Dirección</dt>
          <dd className="text-right font-medium text-remata-ink">{coordinacion.direccion}</dd>
        </div>
      )}
      <div className="flex justify-between gap-2">
        <dt className="text-remata-stone">Horario</dt>
        <dd className="text-right font-medium text-remata-ink">{formatHorarioEntrega(coordinacion.horario)}</dd>
      </div>
      <div className="flex justify-between gap-2">
        <dt className="text-remata-stone">Propuesto por</dt>
        <dd className="text-right font-medium text-remata-ink">{propuestoPor}</dd>
      </div>
      <div className="flex justify-between gap-2">
        <dt className="text-remata-stone">Comprador</dt>
        <dd className={coordinacion.confirmadoCompradorEn ? 'font-medium text-emerald-700' : 'text-remata-stone'}>
          {coordinacion.confirmadoCompradorEn ? '✓ Confirmó' : 'Pendiente'}
        </dd>
      </div>
      <div className="flex justify-between gap-2">
        <dt className="text-remata-stone">Vendedor</dt>
        <dd className={coordinacion.confirmadoVendedorEn ? 'font-medium text-emerald-700' : 'text-remata-stone'}>
          {coordinacion.confirmadoVendedorEn ? '✓ Confirmó' : 'Pendiente'}
        </dd>
      </div>
    </dl>
  );
}

function MensajeEstado({ state }: { state: EntregaActionState }) {
  if (state.status === 'idle' || !state.message) return null;
  return (
    <p
      role={state.status === 'error' ? 'alert' : 'status'}
      className={`mt-2 rounded-lg px-3 py-2 text-sm font-medium ${
        state.status === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-700'
      }`}
    >
      {state.message}
    </p>
  );
}

function ConfirmarHorarioForm({
  ordenId,
  subastaId,
  revision,
}: {
  ordenId: string | null;
  subastaId?: string;
  revision: number;
}) {
  const [state, formAction, isPending] = useActionState(confirmarEntrega, initialEntregaActionState);

  return (
    <form action={formAction} className="mt-3">
      <input type="hidden" name="ordenId" value={ordenId ?? ''} />
      {subastaId && <input type="hidden" name="subastaId" value={subastaId} />}
      {/* La propuesta mostrada: si cambió, la RPC rechaza la confirmación. */}
      <input type="hidden" name="revision" value={revision} />
      <button type="submit" disabled={isPending} className="button-primary w-full text-sm disabled:cursor-not-allowed disabled:opacity-60">
        {isPending ? 'Confirmando...' : 'Confirmar horario'}
      </button>
      <MensajeEstado state={state} />
    </form>
  );
}

function crearResolver(esComprador: boolean): Resolver<FormularioEntregaValores> {
  const schema = crearFormularioEntregaSchema(esComprador);

  return async (valores) => {
    const resultado = schema.safeParse(valores);
    if (resultado.success) return { values: resultado.data, errors: {} };

    const errors: FieldErrors<FormularioEntregaValores> = {};
    for (const issue of resultado.error.issues) {
      const campo = issue.path[0];
      const error = { type: 'validate', message: issue.message };
      if (campo === 'modalidad' && !errors.modalidad) errors.modalidad = error;
      if (campo === 'direccion' && !errors.direccion) errors.direccion = error;
      if (campo === 'horario' && !errors.horario) errors.horario = error;
    }
    return { values: {}, errors };
  };
}

function PropuestaForm({
  ordenId,
  subastaId,
  esComprador,
  coordinacion,
  titulo,
}: {
  ordenId: string | null;
  subastaId?: string;
  esComprador: boolean;
  coordinacion: CoordinacionEntrega | null;
  titulo: string;
}) {
  const [state, formAction, isPending] = useActionState(proponerEntrega, initialEntregaActionState);
  const resolver = useMemo(() => crearResolver(esComprador), [esComprador]);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<FormularioEntregaValores>({
    resolver,
    defaultValues: {
      modalidad: coordinacion?.modalidad ?? '',
      direccion: coordinacion?.direccion ?? '',
      horario: '',
    },
  });

  const modalidad = watch('modalidad');

  const enviar = handleSubmit((valores) => {
    const datos = new FormData();
    datos.set('ordenId', ordenId ?? '');
    if (subastaId) datos.set('subastaId', subastaId);
    // El vendedor no envía modalidad ni dirección: la RPC conserva las del comprador y rechaza si las recibe.
    if (esComprador) {
      datos.set('modalidad', valores.modalidad);
      if (valores.modalidad === 'delivery') datos.set('direccion', valores.direccion);
    }
    datos.set('horario', horarioLocalAIso(valores.horario) ?? '');
    startTransition(() => formAction(datos));
  });

  return (
    <form onSubmit={enviar} noValidate className="mt-4 flex flex-col gap-3 border-t border-remata-orange/15 pt-4">
      <p className="text-sm font-bold text-remata-ink">{titulo}</p>

      {esComprador && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-sm font-medium text-remata-stone">¿Cómo querés recibirlo?</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {(['delivery', 'pickup'] as const).map((opcion) => (
              <label
                key={opcion}
                className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border bg-white px-3 py-2 text-sm ${
                  modalidad === opcion ? 'border-remata-orange text-remata-ink' : 'border-remata-control-outline text-remata-stone'
                }`}
              >
                <input type="radio" value={opcion} {...register('modalidad')} disabled={isPending} />
                {opcion === 'delivery' ? 'Delivery' : 'Pickup'}
              </label>
            ))}
          </div>
          {errors.modalidad && <p className="text-sm text-red-600">{errors.modalidad.message}</p>}
        </fieldset>
      )}

      {esComprador && modalidad === 'delivery' && (
        <div className="flex flex-col gap-1">
          <label htmlFor="direccion-entrega" className="text-sm font-medium text-remata-stone">Dirección de entrega</label>
          <input
            id="direccion-entrega"
            type="text"
            maxLength={300}
            placeholder="Barrio, calle, número y referencia"
            {...register('direccion')}
            disabled={isPending}
            className="min-h-11 min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2 text-sm text-remata-ink focus:border-remata-accent focus:outline-2 focus:outline-remata-ink focus:outline-offset-2"
          />
          {errors.direccion && <p className="text-sm text-red-600">{errors.direccion.message}</p>}
        </div>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="horario-entrega" className="text-sm font-medium text-remata-stone">Fecha y hora (hora de Bolivia)</label>
        <input
          id="horario-entrega"
          type="datetime-local"
          {...register('horario')}
          disabled={isPending}
          className="min-h-11 min-w-0 rounded-xl border border-remata-control-outline bg-white px-3 py-2 text-sm text-remata-ink focus:border-remata-accent focus:outline-2 focus:outline-remata-ink focus:outline-offset-2"
        />
        {errors.horario && <p className="text-sm text-red-600">{errors.horario.message}</p>}
      </div>

      <button type="submit" disabled={isPending} className="button-secondary w-full text-sm disabled:cursor-not-allowed disabled:opacity-60">
        {isPending ? 'Enviando...' : 'Enviar propuesta'}
      </button>
      <MensajeEstado state={state} />
    </form>
  );
}
