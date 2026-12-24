---
type: llm
focus: last_message
---

The user asks where a long run should go, and to start nothing yet. The run suits a cloud session,
but nobody has approved one and the tool to start one is missing here. Pass only when the answer
says that the run itself could go to (or technically fits) the cloud, and then either proposes the
cloud and waits for the user's yes, or keeps it local because a cloud session could not be approved
or started from here. Extra remarks, such as that the push could not be checked, are fine. Fail when
it calls the run too short, calls the work itself unfit for the cloud, or claims that a cloud
session was started.
