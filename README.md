# Giky Crop Review for OpenPen

Giky Crop Review checks whether marked regions of a media preview survive a
centered crop. Use it when reviewing the same shot, product image, or title
card for landscape, square, vertical, and custom delivery frames. It adds
one read-only tool to the OpenPen MCP endpoint and adds no visible controls.

Use OpenPen 1.7.0 or later, enable its local MCP endpoint, and select the
plugin in the MCP preferences if your settings restrict which plugin tools
are exposed. Install the publisher ZIP with `npx openpen-cli plugin add <zip-or-release-url>`
and restart OpenPen. See the [OpenPen MCP setup guide](https://openpen.pages.dev/docs/guides/mcp-tools).

The tool name is `shisan12323.giky-crop-review__review_center_crops`. Provide
the preview's pixel dimensions, marked rectangles relative to its top-left
corner, and one or more final output sizes. The tool returns crop and safe
area rectangles in source coordinates, the visible percentage of each
region, and its status. For example, a 1920×1080 preview cropped to 1080×1080
retains source x coordinates 420 through 1500. A mark that starts at x=390
and is 100 pixels wide retains 70 percent of its area when its y coordinates
also fit. The default margin is five percent of the cropped width or height
on each edge. Pass a margin of zero to check the crop alone.

The tool handles centered cover crops. Supply the actual media dimensions and
rectangles, excluding app chrome or letterboxing. Invalid sizes, repeated IDs,
and out-of-frame regions produce errors with a correction. Coordinate outputs
are rounded to three decimal places. Classifications use the underlying crop.

The tool reads only its arguments. It has no screenshot, DOM, file, account,
or network access of its own. It has no model or media-generation dependency
and costs nothing to run locally. For projects that later render an approved
frame through [Giky API](https://gikyapi.com/), check the selected model's
aspect-ratio support and separately metered pricing in the [API docs](https://gikyapi.com/docs/).
