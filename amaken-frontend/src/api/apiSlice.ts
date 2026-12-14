import { createApi, type BaseQueryFn } from '@reduxjs/toolkit/query/react';
import { api as request, ApiError } from './client';
import type {
    ApiErrorPayload, AssignableRole, NewReservation, Paginated, PublicUser,
    Reservation, Scope, StaffReservation, UpdateReservationArg, StaffReservationsPage,
} from '../types/api';

interface RequestArgs {
    url: string;
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    params?: Record<string, string | number | undefined>;
}

// Adapter: RTK Query's contract → client.ts. Never throws: { data } or { error }.
// The third type parameter makes `error` an ApiErrorPayload EVERYWHERE in the app.
const clientBaseQuery: BaseQueryFn<RequestArgs, unknown, ApiErrorPayload> = async ({
    url, method = 'GET', body, params,
}) => {
    const search = new URLSearchParams(
        Object.entries(params ?? {})
            .filter(([, v]) => v !== undefined && v !== '')
            .map(([k, v]) => [k, String(v)])
    ).toString();

    try {
        const data = await request<unknown>(search ? `${url}?${search}` : url, {
            method,
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { data };
    } catch (err) {
        if (err instanceof ApiError) {
            return { error: { status: err.status, message: err.message, details: err.details } };
        }
        console.error('Request failed:', err);
        return { error: { status: 'FETCH_ERROR', message: "Can't reach the server." } };
    }
};

// `as const` makes these LITERAL types ('Reservation' | 'User'), not just string[],
// so a tag of any other type, e.g. 'user', is a compile error.
const TAG_TYPES = ['Reservation', 'User'] as const;
type TagType = (typeof TAG_TYPES)[number];

const listTags = (type: TagType) => (result: Paginated<{ _id: string }> | undefined) =>
    result
        ? [...result.data.map((item) => ({ type, id: item._id })), { type, id: 'LIST' }]
        : [{ type, id: 'LIST' }];

// Tagged by the id in the ARGUMENTS, available even when the request failed
const itemTag = (type: TagType) => (_result: unknown, _error: unknown, arg: { id: string }) =>
    [{ type, id: arg.id }];

// 'own' → owner-only route; 'admin' → staff route (the backend checks the permission)
const reservationUrl = (id: string, scope: Scope = 'own') =>
    `/api/reservation/${scope === 'admin' ? 'admin/' : ''}${encodeURIComponent(id)}`;

export const apiSlice = createApi({
    reducerPath: 'api',
    baseQuery: clientBaseQuery,
    tagTypes: TAG_TYPES,
    refetchOnFocus: true,
    refetchOnReconnect: true,
    endpoints: (build) => ({
        // build.query<WhatItReturns, WhatYouPassIn>
        getMyReservations: build.query<Paginated<Reservation>, { page?: number; limit?: number }>({
            query: ({ page = 1, limit = 10 }) => ({ url: '/api/reservation', params: { page, limit } }),
            providesTags: listTags('Reservation'),
        }),

        getStaffReservation: build.query<
            StaffReservationsPage,
            { page?: number; limit?: number; from?: string; to?: string }
        >({
            query: ({ page = 1, limit = 20, from, to }) => ({
                url: '/api/reservation/staff',
                params: { page, limit, from, to },
            }),
            providesTags: listTags('Reservation'),
        }),

        // Owner route returns user as an id; admin route populates it → a union.
        getReservation: build.query<Reservation | StaffReservation, { id: string; scope?: Scope }>({
            query: ({ id, scope }) => ({ url: reservationUrl(id, scope) }),
            providesTags: itemTag('Reservation'),
        }),

        createReservation: build.mutation<Reservation, NewReservation>({
            query: (body) => ({ url: '/api/reservation', method: 'POST', body }),
            invalidatesTags: [{ type: 'Reservation', id: 'LIST' }],
        }),

        updateReservation: build.mutation<Reservation, UpdateReservationArg>({
            query: ({ id, scope, ...body }) => ({ url: reservationUrl(id, scope), method: 'PUT', body }),
            invalidatesTags: (_result, _error, arg) =>
                arg.date !== undefined
                    ? [{ type: 'Reservation', id: arg.id }, { type: 'Reservation', id: 'LIST' }]
                    : [{ type: 'Reservation', id: arg.id }],
        }),

        deleteReservation: build.mutation<{ message: string }, { id: string; scope?: Scope }>({
            query: ({ id, scope }) => ({ url: reservationUrl(id, scope), method: 'DELETE' }),
            invalidatesTags: [{ type: 'Reservation', id: 'LIST' }],
        }),

        getUsers: build.query<Paginated<PublicUser>, { page?: number; limit?: number; q?: string }>({
            query: ({ page = 1, limit = 20, q }) => ({ url: '/api/users', params: { page, limit, q } }),
            providesTags: listTags('User'),
        }),

        setUserRoles: build.mutation<PublicUser, { id: string; roles: AssignableRole[] }>({
            query: ({ id, roles }) => ({
                url: `/api/users/${encodeURIComponent(id)}/roles`,
                method: 'PUT',
                body: { roles },
            }),
            invalidatesTags: (_result, _error, { id }) => [{ type: 'User', id }],
        }),
    }),
});

export const {
    useGetMyReservationsQuery,
    useGetStaffReservationQuery,
    useGetReservationQuery,
    useCreateReservationMutation,
    useUpdateReservationMutation,
    useDeleteReservationMutation,
    useGetUsersQuery,
    useSetUserRolesMutation,
} = apiSlice;