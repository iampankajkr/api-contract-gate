import { EXIT, run } from "./run";

// Setting the code instead of calling exit() lets piped output finish.
try {
  process.exitCode = await run(process.argv.slice(2), {
    out: (text) => console.log(text),
    err: (text) => console.error(text),
  });
} catch (error) {
  // Without this, Node.js would exit with 1, which means problems were found.
  console.error(error);
  process.exitCode = EXIT.failed;
}
