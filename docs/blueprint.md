# **App Name**: CEOLIN Mobilidade Urbana

## Core Features

- **Passenger Dashboard (`/` & `/passenger`)**: Request urban (calculated fare) or rural/intercity (negotiable) rides, view online drivers with vehicle details, track active ride status with audio notifications, access ride history, chat, and manage profile.
- **Driver Dashboard (`/driver`)**: Toggle availability status (`online`, `offline`, `urban-trip`, `rural-trip`), accept or reject incoming ride requests, register manual/scheduled rides, negotiate fares via chat, export ride reports (PDF), and manage vehicle/tariffs/profile photo.
- **Operator Dashboard (`/operator`)**: Monitor real-time driver availability, browse passenger/driver lists, and handle support conversations.
- **Admin Dashboard (`/admin` & `/admin/conversations`)**: Manage platform users, verify driver documents, inspect driver status logs, and oversee support conversations.
- **Authentication (`AuthContext`)**: Role-based access (`Passageiro`, `Motorista`, `Atendente`, `Admin`) backed by `src/database/banco.json` and persisted in `localStorage`, with password reset flow (`/reset-password`) integrated with PocketBase.
- **Help & Institutional Docs (`/docs`)**: Built-in documentation for passengers and drivers plus company details (CEOLIN LTDA).

## Architecture Notes

- **Primary Data Store ("Git as a CMS")**: `src/database/banco.json` managed through `useDatabaseManager` and `/api/save-content` (GitHub Contents API).
- **Partial PocketBase Integration**: Real-time negotiation chat, document verification, status logs, and password reset routes connect via `src/lib/pocketbase.ts`.

## Style Guidelines

- **Primary color**: Crimson red (`hsl(0 72.2% 50.6%)`) for primary actions, brand highlights, and focus rings.
- **Background & Surface**: Clean white (`hsl(0 0% 100%)`) cards and muted neutral surfaces (`bg-muted/40`) with dark mode CSS variables defined in `src/app/globals.css`.
- **Headline font**: `'Space Grotesk'`, sans-serif (`--font-space-grotesk`), for titles and section headings.
- **Body font**: `'Inter'`, sans-serif (`--font-inter`), for readable UI copy and tables.
- **Iconography & Layout**: `lucide-react` geometric icons, responsive card/tab-based dashboards built with Radix UI (`shadcn/ui`), and subtle state feedback via toast notifications and audio cues.