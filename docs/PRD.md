# Product Requirements Document (PRD)

# Automated Sheet Nesting for Steel Fabrication

**Version:** 1.0

**Status:** MVP

**Last Updated:** June 2026

---

# 1. Product Vision

Automated Sheet Nesting is a cloud-based SaaS application that helps fabrication engineers optimize the placement of parts on raw material sheets before cutting.

The application minimizes material waste, reduces engineering time, and generates professional cutting reports from DXF files.

The long-term vision is to become an intelligent digital assistant for fabrication workshops by automating the entire workflow from technical drawings to optimized cutting plans.

---

# 2. Problem Statement

Fabrication companies spend significant time manually arranging steel parts onto stock sheets before laser, plasma, waterjet, or oxy-fuel cutting.

Current challenges include:

- Manual nesting is time-consuming.
- Material waste directly impacts profitability.
- Existing nesting software is expensive and overly complex for many small and medium-sized companies.
- Engineers often repeat the same workflow for every project.

The product aims to simplify this process while remaining affordable and easy to use.

---

# 3. Target Users

Primary users include:

- Mechanical engineers
- Fabrication engineers
- Steel detailers
- Workshop planners
- CAD technicians

Industries:

- Steel fabrication
- Pressure vessels
- Structural steel
- Industrial piping
- General metal manufacturing

---

# 4. Goals

The MVP should allow users to:

- Upload DXF files containing one or more parts.
- Automatically detect closed part outlines.
- Configure sheet dimensions and cutting constraints.
- Generate an optimized nesting layout.
- View material utilization.
- Export a professional PDF report.
- Save projects for future access.

---

# 5. Non-Goals (MVP)

The following features are intentionally excluded from the first release:

- PDF drawing interpretation
- AI-powered drawing recognition
- Image recognition
- DWG support
- STEP support
- CNC machine output
- ERP integration
- Inventory management
- Offcut management
- Team collaboration
- Advanced analytics
- Mobile application

These features are planned for future versions.

---

# 6. User Workflow

A typical workflow is:

1. Register or log in.
2. Create a new project.
3. Upload one or more DXF files.
4. Review detected parts.
5. Edit quantities if necessary.
6. Define sheet dimensions.
7. Configure cutting constraints.
8. Generate nesting.
9. Review results.
10. Download PDF report.
11. Return later to reopen the project.

---

# 7. Functional Requirements

## Authentication

Users can:

- Register
- Log in
- Log out
- Reset password
- Manage profile

---

## Project Management

Users can:

- Create projects
- Rename projects
- Delete projects
- View project history
- Reopen completed projects

Each project stores:

- Uploaded files
- Parts
- Nesting settings
- Generated layouts
- Reports

---

## File Upload

The MVP supports:

- DXF

Future support:

- PDF
- SVG
- DWG
- STEP
- Images

Requirements:

- Multiple file upload
- Secure validation
- Maximum file size limits
- Unsupported file detection

---

## Part Detection

The application shall:

- Parse DXF geometry.
- Detect closed outlines.
- Convert geometry into internal polygons.
- Ignore non-part entities where possible.

Users can modify:

- Quantity
- Thickness
- Material

---

## Sheet Definition

Users manually enter:

- Width
- Height
- Material (optional)
- Thickness
- Material price (optional)

Future versions will provide reusable stock libraries.

---

## Cutting Constraints

Users may configure:

- Kerf
- Minimum spacing
- Edge margin
- Rotation rules

---

## Nesting Engine

The application shall:

- Group compatible parts.
- Optimize placement.
- Generate multiple sheets if required.
- Calculate utilization.

Two modes:

Fast

- Rectangle approximation

Accurate (Experimental)

- True polygon nesting

---

## Results

The application shall calculate:

- Required sheets
- Material utilization
- Waste percentage
- Estimated weight
- Estimated material cost

Each generated sheet includes a visual layout.

---

## Reports

Users can export:

- PDF report

The report includes:

- Project information
- Sheet layouts
- Utilization
- Waste
- Material summary
- Cost summary

---

# 8. Non-Functional Requirements

## Performance

- Upload completes within reasonable time.
- Typical nesting completes in under 30 seconds.
- UI remains responsive during processing.

---

## Security

- HTTPS
- Password hashing
- Secure authentication
- Authorization
- File validation
- Rate limiting
- Encrypted storage
- Audit logging
- Secure payment handling

---

## Accessibility

- Keyboard navigation
- Screen reader support
- Sufficient color contrast

---

## Internationalization

MVP:

- English
- French

Future:

- Portuguese
- Spanish
- Arabic

---

## Responsive Design

Support:

- Desktop
- Tablet
- Mobile

Desktop remains the primary experience.

---

## Theme

Support:

- Light mode
- Dark mode

---

# 9. Success Metrics

The MVP is considered successful if users can:

- Create an account.
- Upload DXF files.
- Generate valid nesting layouts.
- Download reports.
- Complete the workflow without assistance.

Business metrics:

- Active users
- Projects created
- Reports generated
- Subscription conversions
- Customer retention

---

# 10. Future Roadmap

## Version 2

- Stock Library
- Saved material profiles
- Offcut management
- Better cost estimation
- CSV export

---

## Version 3

- PDF parsing
- AI-assisted drawing reading
- OCR
- Image upload
- Automatic quantity recognition

---

## Version 4

- CNC export
- ERP integration
- Team workspaces
- Analytics dashboard
- Inventory synchronization

---

# 11. Constraints

The MVP should:

- Be implemented as a single Next.js application.
- Use PostgreSQL for persistence.
- Be cloud deployable.
- Be modular enough to support future AI services without major refactoring.

---

# 12. Definition of Done

A feature is complete when:

- Requirements are implemented.
- TypeScript passes.
- Tests pass.
- Responsive UI is implemented.
- Dark mode is supported.
- Translations are included.
- Error handling is implemented.
- Loading and empty states exist.
- Documentation is updated.
- Code follows project standards.

---

# 13. Guiding Principles

The project should prioritize:

- Simplicity over complexity.
- Production-ready code.
- Modular architecture.
- Maintainability.
- Security by default.
- Performance.
- Accessibility.
- Scalability.
- Extensibility for future AI capabilities.

Every architectural decision should support long-term evolution without increasing unnecessary complexity in the MVP.
