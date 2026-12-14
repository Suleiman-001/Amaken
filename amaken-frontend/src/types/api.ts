// --Users--
export type RoleName = 'ROLE_USER' | 'ROLE_MODERATOR' | 'ROLE_ADMIN'; // API output
export type AssignableRole = 'user' | 'moderator' | 'admin';      // setRol input

export interface PublicUser {
    _id: string;
    username: string;
    email: string;
    roles: RoleName[];
}

// --Reservations--
export interface Reservation {
    _id: string;
    name: string;
    date: string;
    people: number;
    phoneNumber?: string;
    email?: string;
    event?: string;
    user: string;
    createdAt: string;
    updatedAt: string;
}

// Staff endpoints populate the user; null if that user document no longer exists
export interface StaffReservation extends Omit<Reservation, 'user'> {
    user: Pick<PublicUser, '_id' | 'username' | 'email'> | null;
}

export type Scope = 'own' | 'admin';

export interface NewReservation {
    name: string;
    date: string;              // "YYYY-MM-DD", restaurant time
    time: string;              // "HH:mm", restaurant time
    people: number;
    phoneNumber?: string;
    email?: string;
    event?: string;
}

// Absent = leave unchanged; null = remove the field
export type ContactChanges = Partial<Record<'name' | 'phoneNumber' | 'email' | 'event', string | null>>

// The backend rule "date, time and people together" as a TYPE: all three, or none.
interface SlotChange { date: string; time: string; people: number }
interface NoSlotChange { date?: never; time?: never; people?: never }

export type UpdateReservationArg =
    { id: string; scope?: Scope } & ContactChanges & (SlotChange | NoSlotChange)


// --Shared shapes--
export interface Paginated<T> {
    data: T[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

// The ONE error shape inthe app: clioentBaseQuery and the auth thunks both produce it
export interface ApiErrorPayload {
    status: number | 'FETCH_ERROR';
    message: string;
    details?: Record<string, string> // { field: message } from Mongoose validation
}

export interface StaffReservationsPage extends Paginated<StaffReservation> {
    usersUnavailable?: boolean
}