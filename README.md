# Plate Optimizer

A SaaS application for fabrication engineers that automatically arranges
parts on sheets of material to reduce cutting waste.

Live demo: https://plate-optimizer.vercel.app

## What it does
- [Import parts from DXF drawings]
- [Generate a layout for each sheet]
- [Export the layout as a PDF]

## Stack
Next.js 16, React 19, TypeScript, React Query, Prisma, PostgreSQL,
Tailwind CSS, shadcn/ui, Stripe

## How I work with Claude Code
- Requirements, architecture and coding standards are written first.
- If generated code conflicts with those documents, the documents win.
- Claude stops and asks when a requirement is unclear.

## Run it
pnpm install
pnpm dev
pnpm test
pnpm e2e
