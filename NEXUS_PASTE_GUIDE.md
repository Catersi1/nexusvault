# Nexus PDF Extract — Where to Paste Each Block

You can use the **standalone file** `nexus-pdf-extract.html` as-is (open in browser).  
If you prefer to add these pieces to your own page, use the blocks below.

---

## 1. Settings UI — Where to paste

- **In your HTML:** Paste the **Settings modal** and the **main API URL display** where you want settings to appear (e.g. inside a sidebar or at the top of the page).
- **In your CSS:** Paste the **modal and form styles** into your existing stylesheet or a `<style>` block.
- **In your JS:** Paste the **storage + settings logic** (getApiUrl, setApiUrl, syncInputsFromStorage, and the button listeners) so it runs after the DOM is ready (e.g. in a `DOMContentLoaded` handler or at the end of the body).

**Storage key used:** `nexus_local_api_url`  
**Default URL:** `http://localhost:1234/v1`

---

## 2. PDF to Base64 — Where to paste

- **In your HTML:** Include PDF.js once, before any script that uses it:
  ```html
  <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
  ```
- **In your JavaScript:** Paste the **`pdfPageToBase64`** function anywhere in your script (e.g. in a `nexus.js` file or inside a `<script>`). Optionally set the worker right after loading PDF.js:
  ```js
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  ```

**Usage:**  
`const base64 = await pdfPageToBase64(pdfFile, pageNumber);`  
— Returns a string like `data:image/jpeg;base64,...`.

---

## 3. Extraction API Call — Where to paste

- **In your JavaScript:** Paste the **`extractWithVisionApi`** function in the same script as above (after `getApiUrl` / storage helpers so it can read the saved API URL).

**Usage:**  
`const text = await extractWithVisionApi(base64DataUrl);`  
— Sends to `{yourSavedUrl}/chat/completions`, logs the result with `console.log('Nexus extraction result:', text)` and returns the text.

**Payload shape (OpenAI-compatible):**  
- `model`: `"local-model"`  
- `messages`: one user message with a text part and an `image_url` part (your Base64 data URL)  
- `temperature`: `0.1`

---

## Quick flow in your own page

1. User picks a PDF and (optionally) a page number.
2. Call `base64 = await pdfPageToBase64(file, pageNumber)`.
3. Call `text = await extractWithVisionApi(base64)`.
4. Use `text` (and optionally `console.log('Nexus extraction result:', text)`).

All of this is already wired in `nexus-pdf-extract.html` so you can test immediately by opening that file in the browser.
