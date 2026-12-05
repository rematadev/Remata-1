-- =============================================================================
-- Bids can only be created through procesar_puja().
--
-- The old policy let any authenticated user insert a row in `pujas` with their
-- own comprador_id, skipping every rule (seller bidding on own auction,
-- minimum increment, closed auction, timer). procesar_puja now runs as
-- SECURITY DEFINER, so clients no longer need direct insert rights.
-- =============================================================================

drop policy if exists "pujas_insert_authenticated" on public.pujas;
