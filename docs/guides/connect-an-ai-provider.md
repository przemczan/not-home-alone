# Connect an AI provider

With an AI provider, members get **Just say it** on Today. They type "dentist
Friday at 5, buy milk", and NotHomeAlone suggests the event and the shopping
item in it. Nothing is added until they confirm.

It is off until an admin connects one. NotHomeAlone doesn't run a model itself.

## Which one to choose

| | What you need | Where sentences go |
|---|---|---|
| **Claude** | A key from Anthropic's Console, with credit. A Claude subscription doesn't include it | Anthropic |
| **OpenAI** | A key from OpenAI's platform, with credit | OpenAI |
| **A model at home** | A computer that runs one, with Ollama, LM Studio, llama.cpp or vLLM | They stay on your network |

A small server such as a 2 GB Raspberry Pi can't run a model beside
NotHomeAlone. Run the model on another computer in your home.

**What is sent:** the sentence, the date, the time and time zone, the language,
and what may be suggested. Never your family's names, items or addresses, unless
someone types them.

## Get a model at home ready

Skip this for Claude or OpenAI. With [Ollama](https://ollama.com/), on the
computer that will run it:

1. Install Ollama and get a model: `ollama pull <model>`. Choose the largest one
   the computer runs well, as small ones often can't answer in the form needed.
2. Let the rest of your home reach it. Ollama listens only to its own computer
   until you set `OLLAMA_HOST=0.0.0.0` for it and restart it. It then answers
   anyone in your home network without a key, so never forward its port on the
   router.
3. Its address is that computer's address in your home, with port 11434 and
   `/v1`: `http://192.168.1.20:11434/v1`.

LM Studio, llama.cpp and vLLM work the same way, each with its own port and `/v1`
at the end.

If the model runs on the server itself and you installed with the script, use
`http://127.0.0.1:11434/v1` and leave `OLLAMA_HOST` as it is. With Compose,
`127.0.0.1` is the container, so use the server's address in your home.

## Connect it

In **Settings › Integrations**, under **AI provider**, press **Connect a
provider**:

1. Choose **Claude**, or **OpenAI-compatible** for OpenAI or a model at home.
2. For OpenAI-compatible, give the **address**. OpenAI's is
   `https://api.openai.com/v1`. For a model at home, tick **This address is in my
   home network**.
3. Give the **key**. A model at home usually needs none. The key is kept
   encrypted and never shown again.
4. Press **List the models** and choose one, or type its name.
5. Press **Test**. It tries "buy milk". A model at home may need a minute to load
   the first time.
6. When it says **It works**, turn it on.

**Children may use it** is off to start. Under **What it may suggest** you can
take out events, shopping or tasks.

With a paid provider, set a monthly spending limit in your account there. Each
sentence costs a little, and a member can send at most 30 an hour.

## Try it

On Today, type a sentence into **Just say it** and press **Suggest**. Change or
leave out what is wrong, then add the rest. If a name isn't clear, it asks who
you mean.

## When it doesn't work

| What the test says | What to do |
|---|---|
| **No answer** | For a model at home, check that it runs and listens on the home network, not only on its own computer. For the others, check that the server reaches the internet |
| **It took too long to answer** | Test again in a minute, or choose a smaller model |
| **The key was refused** | Copy the whole key again, or make a new one |
| **There is no credit left** | Add credit or raise the limit with the provider |
| **The model or the address wasn't found** | Check the model's name, and that the address ends in `/v1` |
| **It answered, but not in a usable way** | Choose a larger model |

If it stops working later, admins get an alert, and members see that it needs an
admin's attention. To stop using it, turn it off or press **Remove the
provider**, which deletes the key. What was added stays.

## Reference

- [AI provider and "Just say it"](../integrations/ai-provider.md): what is sent,
  the limits and what happens on each failure.
