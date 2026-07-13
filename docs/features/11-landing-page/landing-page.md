```md
# FT-010 — Marketing Website & Landing Page

## Status

Planned

---

# User Story

As a manufacturing engineer, estimator, fabrication shop owner, or CAD designer,

I want to immediately understand what this application does, why it is valuable, and how it can help me produce more accurate quotations,

so that I create an account and start using the platform.

---

# Goals

The landing page should:

- Clearly communicate the product value within 5 seconds.
- Be optimized for SEO.
- Be optimized for conversion.
- Showcase the product using real screenshots.
- Explain the complete workflow.
- Build trust.
- Encourage sign-up.
- Rank for manufacturing-related search terms.
- Load extremely fast.
- Follow the existing design system (shadcn/ui + Tailwind).
- Be fully responsive.
- Require almost zero JavaScript for static content.

---

# Business Goals

Primary KPI

- Visitor → Account conversion

Secondary KPIs

- Organic search traffic
- Time on page
- Pricing page visits
- Demo interactions
- Sample report downloads

---

# Audience

Primary

- Laser cutting companies
- Sheet metal fabrication shops
- CNC routing companies
- Waterjet cutting companies
- Manufacturing estimators
- Freelance mechanical engineers
- Industrial designers

Secondary

- Students
- Makers
- Small workshops
- Prototype manufacturers

---

# Product Positioning

This product is NOT a CAD application.

This product is NOT a CAM application.

This product is NOT a G-Code generator.

It is a manufacturing estimation and nesting platform.

Core message

DXF → Optimized Nesting → Material Metrics → Professional Reports

Help customers quote jobs faster and with greater confidence.

---

# Technology Requirements

Framework

- Next.js App Router

Rendering

- Static Rendering (SSG)

Revalidation

None required.

The landing page is fully static.

No dynamic server rendering.

---

# Performance Goals

Lighthouse

Performance

> 95

Accessibility

100

SEO

100

Best Practices

100

First Contentful Paint

<1.2s

Largest Contentful Paint

<2.5s

Cumulative Layout Shift

<0.1

---

# SEO Requirements

Page Title

DXF Nesting Software for Laser Cutting & Sheet Metal Estimation

Meta Description

Optimize DXF sheet layouts, calculate material utilization, estimate project costs, and generate professional PDF reports for manufacturing quotations.

Keywords

- DXF nesting software
- Sheet nesting
- Laser cutting software
- Material utilization
- Manufacturing estimation
- CNC nesting
- Sheet layout optimization
- DXF optimizer
- Nesting software
- Fabrication quoting

OpenGraph

Twitter Card

Structured Data

SoftwareApplication schema

Organization schema

Breadcrumb schema

Canonical URL

Sitemap

Robots

---

# Navigation

Top Navigation

Logo

Features

Pricing

Blog

FAQ

Login

Get Started

Sticky on scroll.

Transparent over hero.

Solid background after scrolling.

Mobile navigation required.

---

# Section 1 — Hero

Headline

Quote Laser Cutting Jobs in Minutes, Not Hours.

Subheadline

Upload DXF files, optimize sheet layouts, calculate material costs, and generate professional PDF reports—all from your browser.

Primary CTA

Start Nesting for Free

Secondary CTA

View Sample Report

Hero Visual

Two-column layout.

Left

Raw DXF preview.

Right

Finished nesting report.

Include visible metrics

Example

Utilization

48.8%

Waste

51.2%

Weight

3.38 kg

Material Cost

€182.45

PDF preview

Sheet layout preview

Project summary

Use real application screenshots whenever possible.

---

# Section 2 — Trusted By

Headline

Built for Modern Manufacturing

Subtitle

Perfect for

Grid

- Laser Cutting
- Sheet Metal Fabrication
- CNC Routing
- Waterjet Cutting
- Engineering Consultants
- Manufacturing Estimators

Use simple monochrome icons.

---

# Section 3 — Workflow

Headline

From DXF to Customer Quote

Four cards

1

Upload DXF

Upload one or more DXF files.

↓

2

Review Parts

Automatically detect and validate parts.

↓

3

Optimize Layout

Generate optimized sheet layouts.

↓

4

Download Report

Generate a professional PDF report.

---

# Section 4 — Problem / Solution

Two-column layout.

Problem

Manual nesting

Guessing material usage

Inaccurate quotations

Material waste

Hours spent preparing reports

Solution

Automatic nesting

Deterministic geometry

Accurate utilization

Cost calculations

Professional reports

Highlight measurable business value.

---

# Section 5 — Features

Grid of feature cards.

## DXF Parsing

Upload DXF files without modifying originals.

---

## Automatic Part Detection

Extract polygons and circles automatically.

---

## Precision Nesting

Configure

- Kerf
- Margin
- Rotation
- Sheet size
- Part spacing

---

## Cost Calculation

Calculate

Material cost

Weight

Waste

Utilization

---

## Interactive Viewer

Pan

Zoom

Inspect layouts

Multiple sheets

---

## Professional Reports

Generate

PDF

Material summaries

Visual layouts

Statistics

---

## Browser Based

No installation.

Runs entirely in the browser.

---

## Deterministic Geometry

Screen and PDF always match.

---

# Section 6 — Interactive Demo

Optional for MVP.

Embed a read-only viewer.

Allow

Zoom

Pan

Switch sheets

No login.

No editing.

No uploads.

Pure demonstration.

---

# Section 7 — Screenshots

Display real application screenshots.

Suggested order

Dashboard

↓

Project

↓

DXF Detection

↓

Parts Confirmation

↓

Nested Viewer

↓

PDF Report

Clickable lightbox.

---

# Section 8 — Benefits

Instead of features, explain outcomes.

Example cards

Save hours preparing quotations

Reduce expensive material waste

Win more bids

Professional client reports

Accurate material costing

Browser-based workflow

---

# Section 9 — Pricing

Free

- 3 Projects
- 10 Nesting Runs / month
- Interactive Viewer
- DXF Upload
- Basic Reports

CTA

Create Free Account

---

Pro

€29 / month

Unlimited Projects

Unlimited Nesting

PDF Reports

Cost Calculation

Weight Calculation

Priority Processing

Future AI Optimization

CTA

Upgrade to Pro

Highlight this plan.

---

# Section 10 — FAQ

Include at least

## Are my DXF files secure?

Private storage.

Authenticated access.

No public URLs.

---

## Do I need to install software?

No.

Runs entirely in your browser.

---

## Does this generate G-Code?

No.

It generates manufacturing layouts and reports.

---

## Can I upload multiple DXF files?

Yes.

---

## Which DXF versions are supported?

Document supported versions.

---

## Can I share reports?

Yes.

Download PDF.

---

# Section 11 — Final CTA

Headline

Ready to Quote Faster?

Text

Stop estimating by eye.

Generate accurate layouts and professional reports in minutes.

Buttons

Start Free

View Demo

---

# Footer

Logo

Navigation

Features

Pricing

Blog

FAQ

Privacy

Terms

Contact

LinkedIn

GitHub

Copyright

---

# Blog

Create blog infrastructure.

Static pages.

ISR optional.

Initial articles

How to Calculate Material Utilization

How to Reduce Sheet Waste

Laser Cutting Quote Guide

Understanding Kerf

DXF Nesting Explained

Best DXF Nesting Software

Manufacturing Cost Estimation

How to Optimize Sheet Layouts

---

# Free SEO Tools

Create dedicated landing pages.

Future features.

Examples

DXF Viewer

SVG Viewer

Material Weight Calculator

Steel Weight Calculator

Aluminium Weight Calculator

Kerf Calculator

Material Cost Calculator

Sheet Yield Calculator

Polygon Area Calculator

DXF Validator

These pages should rank independently.

---

# Accessibility

WCAG AA

Keyboard navigation

Visible focus

ARIA labels

Semantic HTML

Alt text

Accessible forms

Contrast ratio ≥4.5

---

# Responsive Design

Breakpoints

Mobile

Tablet

Desktop

Large Desktop

Hero stacks vertically on mobile.

Cards become single-column.

Navigation becomes drawer.

Screenshots become carousel.

---

# Analytics

Track

Landing page views

CTA clicks

Pricing clicks

Blog visits

Sample report downloads

Signup conversion

---

# Assets Required

Application screenshots

Dashboard

Project page

Nested viewer

PDF report

Industry icons

Logo

Illustrations (optional)

---

# Out of Scope

Authentication

Dashboard

Project management

DXF processing

PDF generation

Billing

Payments

Blog content implementation

SEO article writing

These are separate features.

---

# Acceptance Criteria

- Fully static landing page
- SEO optimized
- Responsive across all devices
- Uses real product screenshots
- Lighthouse ≥95 Performance
- Lighthouse 100 SEO
- Lighthouse 100 Accessibility
- Navigation with sticky header
- Pricing section implemented
- FAQ implemented
- Blog index page scaffolded
- CTA links correctly route to authentication
- Sample report page available
- Clean, modern UI consistent with shadcn/ui
- No layout shift during loading
- Optimized images using next/image
- Metadata configured
- OpenGraph and Twitter cards configured
- Structured data implemented
- Ready for future blog expansion
```
