# Project Hub

This is a web app for showing off a collection of projects, each with its own feature list, screenshots, video, links, and version history. Visitors can browse projects by category, search across everything, and follow the latest updates. The site owner manages all of it from a private admin area, with no coding needed to add projects, write release notes, or change the site text.

## Browsing Projects

- The home page shows every published project as a card with its cover screenshot, category, latest version, and the date it was last updated.
- On each card the image, the project name, and View project open the project, the category label opens that category, and the Featured label opens the Featured page.
- Projects without a screenshot get a colored tile with the first letter of their name instead.
- A project only appears on the public site once it has a feature list or at least one changelog entry.
- Featured projects are pinned to the top of the home page and their category page, marked with a Featured badge.
- A Featured page lists only the projects the site owner has pinned, with a button under its subtitle showing how many there are that scrolls down to the list.
- Category buttons above the project list let visitors show only the projects in one category.
- A Categories page shows each category as a card with its icon, color, description, and number of projects, with the busiest categories first.
- A button in the top banner shows how many projects there are and jumps down to the list. On the home page it uses the logo icon, and on a category page it uses that category's own icon.
- The top menu highlights the page you are on in the same blue as the selected filter button.
- Long lists are split into pages with numbered page links and Previous and Next buttons.
- Clear messages appear when there are no projects, no featured projects, or no categories yet.
- Friendly "page not found" and error pages offer a way back to the home page.
- A back to top button appears once you scroll down a long page.

## Feature Lists and Media

- Give each project one feature list with a title and a description written with simple formatting such as headings, lists, bold text, and links.
- Switch between writing and a live preview of how the formatted text will look.
- Fill in the description from a saved Markdown (.md) file on your device.
- Add an optional project link and purchase link, which are checked to be real web addresses.
- Upload up to 10 screenshots per project in PNG, JPEG, GIF, or WebP format, up to 50MB each.
- Drag and drop files or browse for them, and see a preview of each file before saving, with a button to drop any you picked by mistake.
- Remove individual screenshots that are already saved while editing.
- Add a video by pasting a YouTube or Vimeo link, which is turned into a playable video automatically.
- Or upload one video file in MP4, WebM, or Ogg format, up to 50MB.
- Replaced or removed screenshots and videos are deleted from storage automatically.
- Delete a feature list after a second confirmation click.

## Managing Projects

- The admin dashboard lists all projects with their category, public web address, and total count, split into pages.
- A filter switches the dashboard between all projects and featured projects only.
- Add a project with a name, an optional category, and an optional Featured tick.
- Rename a project, change its category, or pin and unpin it at any time.
- Each project gets a readable web address made from its name, kept unique automatically.
- Change the order projects appear in by dragging them, and the new order saves on its own.
- While you drag, the row lifts with a shadow and follows your pointer, and a dashed slot shows where it will land. Pressing Esc or switching to another tab puts it back without saving.
- Reorder featured projects separately from the full list.
- Delete a project after a second confirmation click, which also removes its screenshots and uploaded video.
- Quick buttons on each project open its feature list, changelog, edit form, or live public page.
- A top bar offers shortcuts to view the public site or add a new project from any admin page.

## Search

- Open a search window from any public page with the Search button or by pressing Ctrl+K, or Command+K on a Mac.
- Results appear as you type, grouped into projects and categories, with category labels and Featured badges.
- Search looks through project names, category names, and the text of each feature list, and every word you type must match.
- Move through results with the arrow keys, open one with Enter, and close the window with Esc.
- Your last five searches are remembered on your device, and you can remove one or clear them all.
- A Random search button fills in a suggested search term for you.
- A Random project button takes you straight to a project picked at random.
- A full search results page at an address like /search/your words shows up to 50 matching projects and all matching categories as cards, with a tip to add words when there are more.
- A clear message appears when nothing matches what you typed.

## Project Pages

- Each project has its own page showing its name, category, Featured badge, latest version, and last update date.
- Project link and Purchase now buttons open in a new tab when the site owner has added them.
- The feature list is shown with its formatting, headings, and links.
- A large main screenshot is followed by a strip of the others, and clicking any of them opens it full size.
- The full size view closes with the close button, the Esc key, or a click outside the image.
- A video overview plays either the YouTube or Vimeo video or the uploaded video file.
- A changelog timeline lists every release newest first, with version, type, date, title, and notes.
- A More projects section suggests a handful of other projects picked at random.
- Clear messages appear when a project has no feature list or no changelog yet.

## Security and Privacy

- The admin area is protected by a sign in page with a single username and password set by the site owner.
- Sign in is blocked for 15 minutes after 10 failed attempts.
- Admin sessions end automatically after 8 hours, and you can sign out at any time.
- Every admin form is protected against being submitted from another website.
- The admin area can be limited to a list of approved internet addresses, which is off by default.
- Uploaded files are checked to make sure they really are images or videos.
- Formatted text is cleaned so it cannot carry harmful content onto the site.
- Admin pages, search pages, and error pages are kept out of search engines.
- Admin pages are never saved in the browser's cache, so they cannot be reopened after signing out.

## Site Settings

- Change the site name, shown in the logo, page titles, and footer, without restarting the site.
- Change the footer text, where {year} becomes the current year and {name} becomes the site name.
- Pick the icon shown in the logo beside the site name, and on the home page project count button, from the same searchable set used for categories.
- Change the home page heading and the line of text under it.
- Change the line of text under the heading on the Categories page and on the Featured page.
- Choose how many random projects appear under More projects, or set it to 0 to hide that section.
- Choose how many projects or updates each public page shows, and how many projects each admin page shows.
- Choose whether the category label sits below the project name or in the top left corner of each card.
- Leave any setting empty to go back to the default, which is shown next to each field.

## Categories

- Create categories with a name and an optional description of up to 300 characters.
- Pick an icon for each category from a searchable set of about 70 icons.
- Pick one of six colors for each category, with the least used color chosen for you by default.
- Each category gets a readable web address made from its name, and two categories cannot share a name.
- Edit a category's name, icon, color, or description at any time.
- See how many projects are in each category.
- A category can only be deleted once it has no projects, and categories in use are marked as such.

## Updates and Version History

- Add changelog entries to a project with a version number, a type of New, Improved, or Fixed, a date, a title, and formatted notes.
- The date field starts on today's date.
- Edit any entry, including moving it to a different project.
- Delete an entry after a second confirmation click.
- A public Updates page lists every release across all projects, newest first.
- Filter the Updates page by category, by type of change, or both.

## Search Engine Visibility

- Each page tells search engines its preferred web address, so duplicate addresses are not counted twice.
- Search engines receive a description of the site, its project lists, its categories, and each project with its version, screenshots, and summary.
- Project and category pages include a breadcrumb trail for search results.

## Accessibility

- Smooth scrolling and drag animations are turned off for people who ask their device to reduce motion.
- Projects can be reordered with the keyboard by holding Alt and pressing the Up or Down arrow.
- Search results, save messages, and filter buttons are announced to screen readers.

## Mobile and Devices

- On mobile devices the admin area swaps its sidebar for a scrolling menu bar across the top.
- Tables in the admin area stack into easy to read rows on small screens.
