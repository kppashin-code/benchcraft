import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from mcp.server.mcpserver import MCPServer
from mcp.types import ToolAnnotations

from benchcraft import helper

READ = ToolAnnotations(readOnlyHint=True)
OPEN = ToolAnnotations(readOnlyHint=True, openWorldHint=True)

server = MCPServer("benchcraft-local", instructions="Zotero on this Mac, read only, and literature search run from this Mac.")

server.tool(annotations=READ, description='Whether the Zotero library was found, and how many items it holds.')(helper.zotero_status)
server.tool(annotations=READ, description='The collections in the library, with item counts.')(helper.zotero_collections)
server.tool(annotations=READ, description='Items in the library, optionally one collection, optionally only tagged or annotated ones.')(helper.zotero_items)
server.tool(annotations=READ, description='One item by its Zotero key, with notes, tags and annotations.')(helper.zotero_item)
server.tool(annotations=READ, description='The readable text of one item, from its PDF where there is one, else its abstract.')(helper.zotero_text)
server.tool(annotations=OPEN, description='Search Europe PMC from this Mac, marking results already in the Zotero library and listing library items that match.')(helper.literature_search)
server.tool(annotations=OPEN, description='Your GitHub repositories, most recently updated first.')(helper.github_repos)
server.tool(annotations=OPEN, description='Image files (figures) in one repository, optionally under a folder.')(helper.github_figures)
server.tool(annotations=OPEN, description='One figure from a repository, as base64, with a link back to it on GitHub.')(helper.github_figure)
server.tool(annotations=READ, description='The calendar links kept on this Mac, by name only.')(helper.calendar_feeds)
server.tool(annotations=None, description='Keep a calendar link (.ics address) on this Mac under a name.')(helper.calendar_feed_add)
server.tool(annotations=None, description='Forget a calendar link kept on this Mac.')(helper.calendar_feed_remove)
server.tool(annotations=OPEN, description='Events on one day (YYYY-MM-DD, local time) from every calendar link kept on this Mac, repeating events included.')(helper.calendar_feed_events)


if __name__ == "__main__":
    server.run("stdio")
