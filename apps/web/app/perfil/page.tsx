import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/queries/get-current-user";
import { pagosActivos, tieneCobros } from "@/lib/cobros/servidor";
import { SeccionQrPerfil } from "@/components/cobros/seccion-perfil";
import { SeccionVerificacionPerfil } from "@/components/verificacion/seccion-perfil";
import { miVerificacion } from "@/lib/verificacion/servidor";
import { EnlacePanel } from "@/components/perfil/enlace-panel";
import { AvisosCuenta } from "@/components/perfil/avisos-cuenta";
import { leerNiveles } from "@/lib/admin/niveles";
import { leerPerfilModerado } from "@/lib/perfil-moderado";
import { formatBoliviaPhone } from "@/lib/validations/auth/phone";
import { FotoPerfil } from "@/components/ui/foto-perfil";
import { CambiarFoto } from "./cambiar-foto";
import { DatosCuentaSection } from "./datos-cuenta-section";
import { SignOutButton } from "./sign-out-button";

export const dynamic = "force-dynamic";

export default async function PerfilPage() {
	const currentUser = await getCurrentUser();

	if (currentUser.status !== "authenticated") {
		redirect("/auth?redirect=/perfil");
	}

	const { user } = currentUser;
	const profile = user.profile;

	if (!profile?.fullName) {
		redirect("/auth/completar-perfil?redirect=/perfil");
	}

	const phoneFormatted = formatBoliviaPhone(user.phone);
	const conPagos = await pagosActivos();
	// Con los pagos prendidos el enlace ya está en la sección del QR.
	const soloCobros = !conPagos && (await tieneCobros(user.id));
	const verificacion = await miVerificacion();
	const moderado = await leerPerfilModerado();
	// Si no se puede saber, el enlace no aparece y el perfil sigue.
	const delEquipo = await leerNiveles().then((niveles) => niveles.length > 0, () => false);

	return (
		<main className="container-shell py-8 sm:py-10">
			<div className="mx-auto max-w-2xl">
				{/* Page header */}
				<div className="mb-6 flex items-center justify-between">
					<div>
						<div className="section-tag mb-1.5">Cuenta</div>
						<h1 className="text-3xl font-bold text-remata-ink">Mi perfil</h1>
					</div>
					<SignOutButton />
				</div>

				{/* Avatar + Info principal */}
				<div className="flex items-center gap-5 rounded-2xl border border-remata-stone/10 bg-white p-5 shadow-[var(--shadow-card)]">
					<div className="avatar-amber h-20 w-20 shrink-0 text-3xl font-bold">
						<FotoPerfil ruta={profile.fotoPerfil}>
							{profile.fullName.charAt(0).toUpperCase()}
						</FotoPerfil>
					</div>
					<div className="min-w-0 flex-1">
						<p className="truncate text-xl font-bold text-remata-ink">
							{profile.fullName}
						</p>
						<p className="mt-0.5 text-sm text-remata-stone">
							+591 {phoneFormatted}
						</p>
						{profile.storeSlug && (
							<Link
								href={`/tiendas/${encodeURIComponent(profile.storeSlug)}`}
								className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-remata-sand px-3 py-1 text-xs font-medium text-remata-orange hover:bg-remata-peach transition-colors"
							>
								🏪 @{profile.storeSlug}
							</Link>
						)}
						<CambiarFoto usuarioId={user.id} actual={profile.fotoPerfil ?? null} bloqueadaHasta={moderado?.foto?.hasta} />
					</div>
				</div>

				{await AvisosCuenta(moderado)}
				{delEquipo && <EnlacePanel />}

				<DatosCuentaSection
					verificacion={verificacion?.estado}
					nombreBloqueadoHasta={moderado?.nombre?.hasta}
					datos={{
						nombre: profile.nombre,
						apellido: profile.apellido,
						email: profile.email,
						ciudad: profile.ciudad,
						zona: profile.zona,
						mostrarTelefono: profile.mostrarTelefono,
					}}
				/>

				<SeccionVerificacionPerfil verificacion={verificacion} />

				{conPagos && <SeccionQrPerfil usuarioId={user.id} />}
				{soloCobros && (
					<Link
						href="/perfil/cobros"
						className="mt-4 flex min-h-11 items-center justify-center rounded-2xl border border-remata-stone/10 bg-white p-4 text-sm font-semibold text-remata-accent"
					>
						Ver mis cobros
					</Link>
				)}

				{/* Sección: Información de cuenta */}
				<section aria-labelledby="perfil-cuenta" className="mt-4 rounded-2xl border border-remata-stone/10 bg-white p-5">
					<h2 id="perfil-cuenta" className="text-base font-bold text-remata-ink">Cuenta</h2>
					<dl className="mt-3 flex flex-col divide-y divide-remata-stone/8">
						<div className="flex items-center justify-between py-2.5">
							<dt className="text-xs text-remata-stone">Celular verificado</dt>
							<dd className="text-sm font-medium text-remata-ink">
								+591 {phoneFormatted}
							</dd>
						</div>
						{profile.storeSlug && (
							<div className="flex items-center justify-between py-2.5">
								<dt className="text-xs text-remata-stone">Tienda</dt>
								<dd className="text-sm font-medium text-remata-orange">
									@{profile.storeSlug}
								</dd>
							</div>
						)}
					</dl>
					<NavRow href="/auth/recuperar" label="Cambiar contraseña" accent />
				</section>

				{/* Links rápidos */}
				<section className="mt-4 rounded-2xl border border-remata-stone/10 bg-white p-5">
					<h2 className="text-base font-bold text-remata-ink">Actividad</h2>
					<nav className="mt-3 flex flex-col">
						<NavRow href="/perfil/envios" label="Mis entregas" />
						<NavRow href="/mis-subastas" label="Mis publicaciones" />
						<NavRow
							href="/publicar"
							label="Publicar nueva subasta"
							accent
						/>
						<NavRow href="/mis-ordenes" label="Mis pujas" />
						<NavRow href="/lives/ayudar" label="Ayudar en un live" />
					</nav>
				</section>

			</div>
		</main>
	);
}

type NavHref = "/auth/recuperar" | "/perfil/envios" | "/mis-subastas" | "/publicar" | "/mis-ordenes" | "/lives/ayudar";

function NavRow({
	href,
	label,
	accent,
}: {
	href: NavHref;
	label: string;
	accent?: boolean;
}) {
	return (
		<Link
			href={href}
			className="flex items-center justify-between rounded-xl px-3 py-3 text-sm transition-colors hover:bg-remata-sand/40"
		>
			<span
				className={
					accent ? "font-medium text-remata-orange" : "text-remata-ink"
				}
			>
				{label}
			</span>
			<span className="text-remata-secondary">→</span>
		</Link>
	);
}
