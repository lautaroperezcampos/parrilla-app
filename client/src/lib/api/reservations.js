import { supabase } from '../supabaseClient'

// Reservas de mesa (tabla reservations, migración 009).

const SELECT = '*, tables(number)'

// Reservas de un día, por hora.
export async function getReservations(date) {
  const { data, error } = await supabase
    .from('reservations')
    .select(SELECT)
    .eq('date', date)
    .order('time')
  if (error) throw error
  return data
}

// Las que vienen después de un día (para ver lo que viene), sin las canceladas.
export async function getUpcomingReservations(afterDate, limit = 30) {
  const { data, error } = await supabase
    .from('reservations')
    .select(SELECT)
    .gt('date', afterDate)
    .neq('status', 'cancelada')
    .order('date')
    .order('time')
    .limit(limit)
  if (error) throw error
  return data
}

function clean(r) {
  return {
    date: r.date,
    time: r.time,
    name: r.name.trim(),
    people: r.people === '' || r.people == null ? null : Number(r.people),
    phone: r.phone?.trim() || null,
    table_id: r.table_id ? Number(r.table_id) : null,
    notes: r.notes?.trim() || null
  }
}

export async function createReservation(r) {
  const { error } = await supabase.from('reservations').insert(clean(r))
  if (error) throw error
}

export async function updateReservation(id, r) {
  const { error } = await supabase.from('reservations').update(clean(r)).eq('id', id)
  if (error) throw error
}

// status: 'pendiente', 'llego' o 'cancelada'
export async function setReservationStatus(id, status) {
  const { error } = await supabase.from('reservations').update({ status }).eq('id', id)
  if (error) throw error
}

export async function deleteReservation(id) {
  const { error } = await supabase.from('reservations').delete().eq('id', id)
  if (error) throw error
}

// Avisa cuando cambia una reserva (desde cualquier dispositivo).
export function subscribeToReservations(onChange) {
  const channel = supabase
    .channel('reservations-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'reservations' }, onChange)
    .subscribe()
  return () => supabase.removeChannel(channel)
}
