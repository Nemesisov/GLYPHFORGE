Full verification of GLYPHFORGE against the spec.

Go through `PROMPT.md` section by section. For every requirement check in the running app that it exists and works (not just that code exists). Especially check:
- UI completely in English
- GPU backend active (performance panel)
- text export copies/pastes correctly
- matrix rain + color gradient animation
- highlight / midtone / shadow color pickers and background designer
- Intensity master slider
- subject-only mode
- all input formats and all export formats
- all 4 reference looks as presets

Output a table: requirement | status (✅ / ⚠️ / ❌) | note. Untick anything in `PLAN.md` that doesn't really work, and fix the ❌ items afterwards.
