import { redirect } from "next/navigation";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth/queries/get-current-user";
import { formatBoliviaPhone } from "@/lib/validations/auth/phone";
import { EditNameForm } from "./edit-name-form";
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
						{profile.fullName.charAt(0).toUpperCase()}
					</div>
					<div className="min-w-0 flex-1">
						<p className="truncate text-xl font-bold text-remata-ink">
							{profile.fullName}
						</p>
						<p className="mt-0.5 text-sm text-remata-stone">
							+591 {phoneFormatted}
						</p>
						{profile.isSeller && profile.storeSlug && (
							<Link
								href={{
									pathname: "/tiendas/[slug]",
									query: { slug: profile.storeSlug },
								}}
								className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-remata-sand px-3 py-1 text-xs font-medium text-remata-orange hover:bg-remata-peach transition-colors"
							>
								🏪 @{profile.storeSlug}
							</Link>
						)}
					</div>
				</div>

				{/* Sección: Editar nombre */}
				<section className="mt-4 rounded-2xl border border-remata-stone/10 bg-white p-5">
					<h2 className="text-base font-bold text-remata-ink">Nombre</h2>
					<p className="mt-0.5 text-xs text-remata-stone">
						Este nombre se muestra en tus pujas y tu tienda.
					</p>
					<div className="mt-4">
						<EditNameForm currentName={profile.fullName} />
					</div>
				</section>

				{/* Sección: Información de cuenta */}
				<section className="mt-4 rounded-2xl border border-remata-stone/10 bg-white p-5">
					<h2 className="text-base font-bold text-remata-ink">Cuenta</h2>
					<dl className="mt-3 flex flex-col divide-y divide-remata-stone/8">
						<div className="flex items-center justify-between py-2.5">
							<dt className="text-xs text-remata-stone">Celular verificado</dt>
							<dd className="text-sm font-medium text-remata-ink">
								+591 {phoneFormatted}
							</dd>
						</div>
						<div className="flex items-center justify-between py-2.5">
							<dt className="text-xs text-remata-stone">Tipo de cuenta</dt>
							<dd>
								<span
									className={`rounded-full px-2.5 py-1 text-xs font-medium ${
										profile.isSeller
											? "bg-remata-sand text-remata-orange"
											: "bg-remata-sand/60 text-remata-stone"
									}`}
								>
									{profile.isSeller ? "Vendedor" : "Comprador"}
								</span>
							</dd>
						</div>
						{profile.isSeller && profile.storeSlug && (
							<div className="flex items-center justify-between py-2.5">
								<dt className="text-xs text-remata-stone">Tienda</dt>
								<dd className="text-sm font-medium text-remata-orange">
									@{profile.storeSlug}
								</dd>
							</div>
						)}
					</dl>
				</section>

				{/* Links rápidos */}
				<section className="mt-4 rounded-2xl border border-remata-stone/10 bg-white p-5">
					<h2 className="text-base font-bold text-remata-ink">Actividad</h2>
					<nav className="mt-3 flex flex-col">
						{profile.isSeller && (
							<>
								<NavRow href="/mis-subastas" label="Mis subastas" />
								<NavRow
									href="/publicar"
									label="Publicar nueva subasta"
									accent
								/>
							</>
						)}
						<NavRow href="/mis-ordenes" label="Mis órdenes" />
					</nav>
				</section>

				{/* Upgrade a vendedor */}
				{!profile.isSeller && (
					<section className="mt-4 rounded-2xl border border-remata-orange/20 bg-remata-peach/40 p-6 text-center">
						<p className="text-base font-bold text-remata-ink">
							¿Querés empezar a vender?
						</p>
						<p className="mt-1 text-sm text-remata-stone">
							Creá tu tienda y publicá productos en subasta.
						</p>
						<Link
							href="/auth/completar-perfil?redirect=/perfil"
							className="button-primary mt-4 inline-flex text-sm"
						>
							Crear mi tienda
						</Link>
					</section>
				)}
			</div>
		</main>
	);
}

type NavHref = "/mis-subastas" | "/publicar" | "/mis-ordenes";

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
			<span className="text-remata-stone/50">→</span>
		</Link>
	);
}
