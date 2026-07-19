# Live Preview — Ryzion

## Responsive Viewports

During Template Preview Mode, the Builder renders a container simulating three distinct device viewports:

* **Mobile**: `w-[375px] h-[667px]` framed within a dark phone frame wrapper.
* **Tablet**: `w-[768px] h-[1024px]` simulating intermediate screens.
* **Desktop**: Full responsive width (`max-w-[1140px]`) showing the layout layout.

Full scrolling of the template layout is supported across all viewports.

## Draft Watermark Overlay

To protect premium templates and restrict unpaid usage, a dynamic watermark overlay is rendered over the preview canvas for all unpaid accounts (`payment_status != 'paid'`).

* **Copy**: `DRAFT PREVIEW — Purchase ₹499 to Publish`
* **Implementation**: An absolute, pointer-events-disabled backdrop-blur container centered over the page.
* **Removal**: Automatically hidden when the account plan is activated (payment successful).

## Performance Optimization

* The Builder is never unmounted or reconstructed during template switches; only the `WeddingRenderer` parameters are swapped reactively.
* Local draft state, undo histories, and UI navigation are preserved.
