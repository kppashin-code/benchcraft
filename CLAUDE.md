# Benchcraft

## Design standards

Always consult DESIGN.md before creating or modifying any user-facing interface.

Maintain consistency with the established design system. Do not introduce new visual patterns
when an existing component can be reused.

Treat UI/UX quality as a core engineering requirement, not a cosmetic refinement to be addressed
later.

There is one frontend, the website in `web/`, served by `benchcraft/app.py`. Styles live in
`web/benchcraft.css` and layout, palette and shortcuts in `web/shell.js`, not in page scripts.
Plans for sign-in, hosting and the database are in `planning/`.
