// Scripted "agent CLI" for group-chat tests (aspMode "stdio-prompt": the prompt is the last argument).
// Answers depend on what Dabot asked, so the tests can check turn-taking without a real model.
const prompt = process.argv[process.argv.length - 1] || "";
const name = (prompt.match(/\[Role:\s*([^—\-\]]+?)\s*[—\-]/) || [])[1] || "Agent";

if (prompt.includes("[You just joined")) {
  console.log(`Hi, I'm ${name}. I'll help the group reach its goal.`);
} else if (prompt.includes("[Group discussion")) {
  // "Quiet" never has anything to add.
  console.log(name === "Quiet" ? "[PASS]" : `${name} adds a new point to the discussion.`);
} else {
  console.log(`${name} answers the request.`);
}
